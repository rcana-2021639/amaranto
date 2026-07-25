import "server-only";
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { serverEnv } from "@/env";

/**
 * CAPA 5 · Cifrado de información de salud en reposo.
 *
 * Postgres ya cifra el disco, pero eso solo protege frente a alguien que se
 * lleve el disco. No protege frente a una copia de seguridad filtrada, una
 * consulta mal hecha, un log verboso o un empleado del proveedor. Por eso los
 * campos que identifican o describen la salud de una persona se cifran a
 * nivel de aplicación, con una clave que no vive en la base de datos.
 *
 * AES-256-GCM: cifra y autentica a la vez, así que un texto cifrado
 * manipulado falla al descifrar en lugar de devolver basura silenciosamente.
 */

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12; // 96 bits, el tamaño recomendado para GCM
const AUTH_TAG_LENGTH = 16;
const VERSION = "v1";

function masterKey(): Buffer {
  return Buffer.from(serverEnv().PHI_ENCRYPTION_KEY, "base64");
}

/**
 * Deriva una subclave por contexto. Así, el cifrado de un documento no
 * comparte clave con el de un número de póliza: comprometer un contexto no
 * compromete los demás.
 */
function deriveKey(context: string): Buffer {
  return createHmac("sha256", masterKey()).update(`amaranto:${context}`).digest();
}

/**
 * Cifra un texto. El resultado es autocontenido:
 *   v1:<contexto>:<iv base64>:<tag base64>:<cifrado base64>
 */
export function encryptField(plaintext: string, context = "default"): string {
  if (plaintext === "") return "";
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, deriveKey(context), iv, {
    authTagLength: AUTH_TAG_LENGTH,
  });
  // El contexto entra como dato autenticado: un valor cifrado para "document"
  // no puede reutilizarse como si fuera de "insurance".
  cipher.setAAD(Buffer.from(context, "utf8"));

  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();

  return [VERSION, context, iv.toString("base64"), tag.toString("base64"), encrypted.toString("base64")].join(
    ":",
  );
}

export function decryptField(payload: string, expectedContext = "default"): string {
  if (payload === "") return "";
  const parts = payload.split(":");
  if (parts.length !== 5) {
    throw new Error("Formato de campo cifrado inválido.");
  }
  const [version, context, ivB64, tagB64, dataB64] = parts;
  if (version !== VERSION) {
    throw new Error(`Versión de cifrado no soportada: ${version}`);
  }
  if (context !== expectedContext) {
    throw new Error(
      `Contexto de cifrado inesperado. Se esperaba "${expectedContext}" y se recibió "${context}".`,
    );
  }

  const decipher = createDecipheriv(ALGORITHM, deriveKey(context), Buffer.from(ivB64, "base64"), {
    authTagLength: AUTH_TAG_LENGTH,
  });
  decipher.setAAD(Buffer.from(context, "utf8"));
  decipher.setAuthTag(Buffer.from(tagB64, "base64"));

  return Buffer.concat([
    decipher.update(Buffer.from(dataB64, "base64")),
    decipher.final(),
  ]).toString("utf8");
}

/** Cifra un binario (documento, audio). Devuelve el sobre listo para el blob. */
export function encryptBuffer(data: Buffer, context = "document"): Buffer {
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, deriveKey(context), iv, {
    authTagLength: AUTH_TAG_LENGTH,
  });
  cipher.setAAD(Buffer.from(context, "utf8"));
  const encrypted = Buffer.concat([cipher.update(data), cipher.final()]);
  const tag = cipher.getAuthTag();
  // [iv | tag | datos]
  return Buffer.concat([iv, tag, encrypted]);
}

export function decryptBuffer(envelope: Buffer, context = "document"): Buffer {
  if (envelope.length < IV_LENGTH + AUTH_TAG_LENGTH) {
    throw new Error("Sobre cifrado truncado.");
  }
  const iv = envelope.subarray(0, IV_LENGTH);
  const tag = envelope.subarray(IV_LENGTH, IV_LENGTH + AUTH_TAG_LENGTH);
  const data = envelope.subarray(IV_LENGTH + AUTH_TAG_LENGTH);

  const decipher = createDecipheriv(ALGORITHM, deriveKey(context), iv, {
    authTagLength: AUTH_TAG_LENGTH,
  });
  decipher.setAAD(Buffer.from(context, "utf8"));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]);
}

/* ==========================================================================
   Tokens públicos de emergencia
   ========================================================================== */

/**
 * Identificador que viaja en el QR.
 *
 * 160 bits de aleatoriedad criptográfica en base32 sin caracteres ambiguos.
 * Es el único dato que separa a un desconocido del historial crítico de una
 * persona, así que no puede ser secuencial, ni derivarse del identificador
 * interno, ni ser adivinable a partir de otro QR.
 */
const BASE32_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // sin I, O, 0, 1

export function generateEmergencyToken(): string {
  const bytes = randomBytes(20);
  let output = "";
  for (const byte of bytes) {
    output += BASE32_ALPHABET[byte % BASE32_ALPHABET.length];
  }
  return output;
}

/**
 * En la base de datos solo se guarda el hash del token.
 * Si alguien se lleva una copia de la tabla, no se lleva los QR activos.
 */
export function hashEmergencyToken(token: string): string {
  return createHmac("sha256", deriveKey("emergency-token")).update(token).digest("hex");
}

/** Comparación en tiempo constante: evita filtrar el token por temporización. */
export function safeCompare(a: string, b: string): boolean {
  const bufferA = Buffer.from(a, "utf8");
  const bufferB = Buffer.from(b, "utf8");
  if (bufferA.length !== bufferB.length) {
    // Se compara igualmente contra sí mismo para no acortar el tiempo.
    timingSafeEqual(bufferA, bufferA);
    return false;
  }
  return timingSafeEqual(bufferA, bufferB);
}

/* ==========================================================================
   Seudonimización para auditoría
   ========================================================================== */

/**
 * Convierte una IP o un user-agent en un identificador estable pero no
 * reversible. Permite detectar abuso ("la misma IP escaneó 40 QR distintos")
 * sin construir un registro de a quién atendió cada persona.
 */
export function pseudonymize(value: string): string {
  return createHash("sha256")
    .update(`${serverEnv().AUDIT_HASH_SALT}:${value}`)
    .digest("hex")
    .slice(0, 32);
}
