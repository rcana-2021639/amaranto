import "server-only";
import { createHash } from "node:crypto";
import { db } from "@/lib/db";
import { pseudonymize } from "@/lib/security/crypto";
import type { AuditAction } from "@/generated/prisma/enums";

/**
 * CAPA 5 (segunda mitad) · Registro de accesos encadenado por hash.
 *
 * Cada entrada incluye el hash de la anterior, así que la bitácora forma una
 * cadena. Borrar o modificar una fila rompe la cadena y `verifyAuditChain()`
 * lo detecta. Esto no impide que alguien con acceso a la base manipule el
 * registro, pero sí impide que lo haga **sin dejar rastro**, que es lo que se
 * le exige a una auditoría.
 *
 * Nada de lo que se guarda aquí identifica directamente a una persona: las IP
 * y los user-agent entran seudonimizados.
 */

export interface AuditEntryInput {
  action: AuditAction;
  userId?: string | null;
  patientId?: string | null;
  resource?: string;
  ip?: string;
  userAgent?: string;
  /** Solo datos no identificativos: contadores, motivos, tipos de recurso. */
  details?: Record<string, string | number | boolean | null>;
}

function computeEntryHash(payload: {
  action: string;
  userId: string | null;
  patientId: string | null;
  resource: string | null;
  details: string | null;
  createdAt: string;
  previousHash: string | null;
}): string {
  return createHash("sha256")
    .update(
      [
        payload.action,
        payload.userId ?? "",
        payload.patientId ?? "",
        payload.resource ?? "",
        payload.details ?? "",
        payload.createdAt,
        payload.previousHash ?? "GENESIS",
      ].join("|"),
    )
    .digest("hex");
}

/**
 * Escribe una entrada de auditoría.
 *
 * Nunca lanza: un fallo al auditar no puede tumbar la operación que se estaba
 * auditando, y menos si esa operación es mostrar el historial de alguien
 * inconsciente. El error se registra en consola para que lo recoja el
 * observability del proveedor.
 */
export async function recordAudit(input: AuditEntryInput): Promise<void> {
  try {
    const previous = await db.accessAuditLog.findFirst({
      orderBy: { createdAt: "desc" },
      select: { entryHash: true },
    });

    const createdAt = new Date();
    const details = input.details ? JSON.stringify(input.details) : null;

    const entryHash = computeEntryHash({
      action: input.action,
      userId: input.userId ?? null,
      patientId: input.patientId ?? null,
      resource: input.resource ?? null,
      details,
      createdAt: createdAt.toISOString(),
      previousHash: previous?.entryHash ?? null,
    });

    await db.accessAuditLog.create({
      data: {
        action: input.action,
        userId: input.userId ?? null,
        patientId: input.patientId ?? null,
        resource: input.resource ?? null,
        ipHash: input.ip ? pseudonymize(input.ip) : null,
        userAgentHash: input.userAgent ? pseudonymize(input.userAgent) : null,
        details,
        previousHash: previous?.entryHash ?? null,
        entryHash,
        createdAt,
      },
    });
  } catch (error) {
    console.error("[audit] no se pudo registrar la entrada", input.action, error);
  }
}

export interface AuditChainVerification {
  valid: boolean;
  checked: number;
  /** Identificador de la primera entrada donde se rompe la cadena. */
  brokenAt?: string;
  reason?: string;
}

/**
 * Recorre la bitácora en orden y comprueba que cada eslabón encaja.
 * Pensado para ejecutarse periódicamente y para responder a una auditoría
 * externa con una respuesta comprobable.
 */
export async function verifyAuditChain(limit = 5000): Promise<AuditChainVerification> {
  const entries = await db.accessAuditLog.findMany({
    orderBy: { createdAt: "asc" },
    take: limit,
    select: {
      id: true,
      action: true,
      userId: true,
      patientId: true,
      resource: true,
      details: true,
      createdAt: true,
      previousHash: true,
      entryHash: true,
    },
  });

  let expectedPrevious: string | null = null;

  for (const entry of entries) {
    if (entry.previousHash !== expectedPrevious) {
      return {
        valid: false,
        checked: entries.length,
        brokenAt: entry.id,
        reason: "El enlace con la entrada anterior no coincide: falta o se alteró un registro.",
      };
    }

    const recomputed = computeEntryHash({
      action: entry.action,
      userId: entry.userId,
      patientId: entry.patientId,
      resource: entry.resource,
      details: entry.details,
      createdAt: entry.createdAt.toISOString(),
      previousHash: entry.previousHash,
    });

    if (recomputed !== entry.entryHash) {
      return {
        valid: false,
        checked: entries.length,
        brokenAt: entry.id,
        reason: "El contenido de la entrada no corresponde con su hash: fue modificada.",
      };
    }

    expectedPrevious = entry.entryHash;
  }

  return { valid: true, checked: entries.length };
}

/** Historial de accesos que ve el paciente sobre su propio perfil. */
export async function listPatientAccessHistory(patientId: string, take = 50) {
  return db.accessAuditLog.findMany({
    where: { patientId },
    orderBy: { createdAt: "desc" },
    take,
    select: {
      id: true,
      action: true,
      resource: true,
      details: true,
      createdAt: true,
    },
  });
}
