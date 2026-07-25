import "server-only";
import { db } from "@/lib/db";
import { recordAudit } from "@/lib/security/audit";
import type { UserRole } from "@/generated/prisma/enums";

/**
 * CAPA 3 · Autorización.
 *
 * La regla del repositorio: **ninguna** consulta de datos clínicos se escribe
 * directamente en una página o un action. Todas pasan por una de estas
 * guardas, que devuelven un `patientId` ya verificado.
 *
 * El motivo es concreto. La fuga más común en aplicaciones médicas no es una
 * inyección SQL: es un `findUnique({ where: { id } })` con un id que viene de
 * la URL y que nadie comprobó que pertenezca a quien pregunta (IDOR). Aquí
 * eso no se puede escribir por accidente, porque no hay forma de obtener un
 * `patientId` sin pasar por la comprobación.
 */

export class AuthorizationError extends Error {
  constructor(
    message: string,
    readonly code: "UNAUTHENTICATED" | "FORBIDDEN" | "NOT_FOUND" = "FORBIDDEN",
  ) {
    super(message);
    this.name = "AuthorizationError";
  }
}

export interface SessionUser {
  id: string;
  email: string;
  role: UserRole;
}

/** Identificador de paciente ya validado. El tipo nominal impide falsificarlo. */
export type AuthorizedPatientId = string & { readonly __brand: "AuthorizedPatientId" };

/**
 * Comprueba que el usuario autenticado es dueño del perfil solicitado.
 * Devuelve el identificador marcado como autorizado.
 */
export async function authorizePatientAccess(
  user: SessionUser | null,
  requestedPatientId: string,
): Promise<AuthorizedPatientId> {
  if (!user) {
    throw new AuthorizationError("Necesitas iniciar sesión.", "UNAUTHENTICATED");
  }

  const profile = await db.patientProfile.findUnique({
    where: { id: requestedPatientId },
    select: { id: true, userId: true },
  });

  if (!profile) {
    throw new AuthorizationError("Perfil no encontrado.", "NOT_FOUND");
  }

  if (profile.userId === user.id) {
    return profile.id as AuthorizedPatientId;
  }

  // Un profesional no accede libremente: necesita una sesión de emergencia
  // abierta para ese paciente. El acceso "porque soy médico" no existe.
  if (user.role === "PROFESSIONAL") {
    const activeEmergency = await db.emergencySession.findFirst({
      where: {
        patientId: profile.id,
        endedAt: null,
        startedAt: { gte: new Date(Date.now() - 12 * 3600 * 1000) },
      },
      select: { id: true },
    });

    if (activeEmergency) {
      await recordAudit({
        action: "MEDICAL_PANEL_ACCESSED",
        userId: user.id,
        patientId: profile.id,
        resource: `emergency-session:${activeEmergency.id}`,
      });
      return profile.id as AuthorizedPatientId;
    }
  }

  await recordAudit({
    action: "SUSPICIOUS_REQUEST_BLOCKED",
    userId: user.id,
    patientId: profile.id,
    resource: "patient-profile",
    details: { reason: "acceso_a_perfil_ajeno", role: user.role },
  });

  // Se responde "no encontrado" a propósito: distinguir entre "no existe" y
  // "existe pero no es tuyo" confirmaría qué perfiles existen.
  throw new AuthorizationError("Perfil no encontrado.", "NOT_FOUND");
}

/** Perfil del propio usuario autenticado. El camino habitual. */
export async function requireOwnPatientProfile(
  user: SessionUser | null,
): Promise<AuthorizedPatientId> {
  if (!user) {
    throw new AuthorizationError("Necesitas iniciar sesión.", "UNAUTHENTICATED");
  }

  const profile = await db.patientProfile.findUnique({
    where: { userId: user.id },
    select: { id: true },
  });

  if (!profile) {
    throw new AuthorizationError("Aún no has creado tu perfil médico.", "NOT_FOUND");
  }

  return profile.id as AuthorizedPatientId;
}

export function requireRole(user: SessionUser | null, ...roles: UserRole[]): SessionUser {
  if (!user) {
    throw new AuthorizationError("Necesitas iniciar sesión.", "UNAUTHENTICATED");
  }
  if (!roles.includes(user.role)) {
    throw new AuthorizationError("No tienes permiso para esta acción.", "FORBIDDEN");
  }
  return user;
}

/**
 * Comprueba que un recurso concreto (documento, consulta, alerta) pertenece
 * al paciente autorizado. Es la segunda mitad de la defensa contra IDOR:
 * la primera valida el paciente, esta valida el recurso dentro del paciente.
 */
export async function assertResourceBelongsToPatient(
  resource: "document" | "consultation" | "alert" | "emergencyToken" | "contact",
  resourceId: string,
  patientId: AuthorizedPatientId,
): Promise<void> {
  const owners: Record<typeof resource, () => Promise<{ patientId: string } | null>> = {
    document: () =>
      db.medicalDocument.findUnique({ where: { id: resourceId }, select: { patientId: true } }),
    consultation: () =>
      db.consultationSession.findUnique({ where: { id: resourceId }, select: { patientId: true } }),
    alert: () =>
      db.medicalSafetyAlert.findUnique({ where: { id: resourceId }, select: { patientId: true } }),
    emergencyToken: () =>
      db.emergencyAccessToken.findUnique({ where: { id: resourceId }, select: { patientId: true } }),
    contact: () =>
      db.emergencyContact.findUnique({ where: { id: resourceId }, select: { patientId: true } }),
  };

  const owner = await owners[resource]();

  if (!owner || owner.patientId !== patientId) {
    throw new AuthorizationError("Recurso no encontrado.", "NOT_FOUND");
  }
}
