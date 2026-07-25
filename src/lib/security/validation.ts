import { z } from "zod";

/**
 * CAPA 4 · Validación, saneamiento y control de archivos.
 *
 * Sobre inyección SQL, que es la preocupación explícita del proyecto: Prisma
 * envía siempre consultas parametrizadas, así que la concatenación de cadenas
 * ni siquiera existe como opción. La regla del repositorio es que `$queryRaw`
 * y `$executeRaw` están prohibidos salvo con plantillas etiquetadas —lo
 * verifica `npm run audit:sql`—. Aun así, todo lo que entra se valida aquí:
 * defensa en profundidad significa no depender de una sola barrera.
 */

/* ==========================================================================
   Saneamiento de texto
   ========================================================================== */

/**
 * Amaranto nunca renderiza HTML proveniente del usuario: React escapa todo lo
 * que interpola. Esta función existe para lo que React no cubre — texto que
 * viaja a un PDF, a un correo o a la síntesis de voz.
 */
/**
 * Caracteres de control C0/C1 (salvo tabulador, salto de línea y retorno) y
 * marcas de dirección bidireccional. Estos últimos son el vector del ataque
 * "Trojan Source": permiten que un texto se **muestre** de una forma y se
 * **almacene** de otra. En un campo de dosis eso es inaceptable.
 */
const INVISIBLE_CHARS = new RegExp(
  "[\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F\\u007F-\\u009F" +
    "\\u200B-\\u200F\\u202A-\\u202E\\u2060-\\u2064\\u2066-\\u206F\\uFEFF]",
  "g",
);

export function sanitizeText(input: string, maxLength = 5000): string {
  return input
    .replace(INVISIBLE_CHARS, "")
    .trim()
    .slice(0, maxLength);
}

/**
 * Texto que va a alimentar un prompt de IA.
 *
 * Un documento médico subido por un tercero es contenido no confiable: puede
 * contener instrucciones dirigidas al modelo. Se neutralizan los delimitadores
 * que usamos para acotar el contenido en el prompt.
 */
export function sanitizeForPrompt(input: string, maxLength = 24_000): string {
  return sanitizeText(input, maxLength)
    .replace(/<\/?(documento_medico|transcripcion|historial|system|assistant|human)>/gi, "")
    .replace(/`{3,}/g, "```");
}

/** Normaliza un identificador público antes de buscarlo. */
export function normalizePublicToken(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z2-9]/g, "").slice(0, 40);
}

/* ==========================================================================
   Esquemas reutilizables
   ========================================================================== */

export const safeString = (max = 200) =>
  z
    .string()
    .trim()
    .min(1, "Este campo es obligatorio")
    .max(max, `No puede superar los ${max} caracteres`)
    .transform((value) => sanitizeText(value, max));

export const optionalSafeString = (max = 200) =>
  z
    .string()
    .trim()
    .max(max, `No puede superar los ${max} caracteres`)
    .transform((value) => sanitizeText(value, max))
    .optional()
    .or(z.literal("").transform(() => undefined));

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email("Introduce un correo electrónico válido")
  .max(254);

/**
 * Contraseñas: se exige longitud antes que complejidad artificial.
 * Una frase larga es más segura y mucho más fácil de recordar para alguien
 * de 70 años que "P@ssw0rd!".
 */
export const passwordSchema = z
  .string()
  .min(12, "Usa al menos 12 caracteres. Una frase que recuerdes funciona muy bien.")
  .max(200, "La contraseña es demasiado larga")
  .refine((value) => !/^(.)\1+$/.test(value), "No uses un solo carácter repetido")
  .refine(
    (value) => !COMMON_PASSWORDS.has(value.toLowerCase()),
    "Esta contraseña aparece en listas de contraseñas filtradas. Elige otra.",
  );

const COMMON_PASSWORDS = new Set([
  "contrasena123",
  "contraseña123",
  "password1234",
  "123456789012",
  "qwertyuiop12",
  "administrador",
  "amaranto1234",
]);

export const phoneSchema = z
  .string()
  .trim()
  .regex(/^\+?[\d\s()-]{7,20}$/, "Introduce un número de teléfono válido")
  .transform((value) => value.replace(/\s+/g, " "));

export const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Usa el formato AAAA-MM-DD")
  .refine((value) => !Number.isNaN(Date.parse(value)), "Fecha inválida");

/** Fecha que no puede estar en el futuro (nacimiento, examen, receta). */
export const pastDateSchema = isoDateSchema.refine(
  (value) => Date.parse(value) <= Date.now() + 86_400_000,
  "La fecha no puede ser posterior a hoy",
);

/* ==========================================================================
   Archivos
   ========================================================================== */

export const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB
export const MAX_AUDIO_SIZE_BYTES = 40 * 1024 * 1024;

export const ALLOWED_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
  "application/pdf",
  "audio/webm",
  "audio/mpeg",
  "audio/mp4",
  "audio/wav",
] as const;

export type AllowedMimeType = (typeof ALLOWED_MIME_TYPES)[number];

/**
 * Firmas de archivo (magic bytes).
 *
 * El `Content-Type` que envía el navegador lo controla quien sube el archivo:
 * un ejecutable renombrado a .jpg llega declarándose como imagen. Lo único
 * fiable son los primeros bytes del contenido.
 */
const MAGIC_SIGNATURES: Array<{ mime: AllowedMimeType; offset: number; bytes: number[] }> = [
  { mime: "image/jpeg", offset: 0, bytes: [0xff, 0xd8, 0xff] },
  { mime: "image/png", offset: 0, bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  { mime: "application/pdf", offset: 0, bytes: [0x25, 0x50, 0x44, 0x46] }, // %PDF
  { mime: "image/webp", offset: 8, bytes: [0x57, 0x45, 0x42, 0x50] }, // WEBP en RIFF
  { mime: "image/heic", offset: 4, bytes: [0x66, 0x74, 0x79, 0x70] }, // ftyp
  { mime: "audio/mpeg", offset: 0, bytes: [0x49, 0x44, 0x33] }, // ID3
  { mime: "audio/wav", offset: 8, bytes: [0x57, 0x41, 0x56, 0x45] }, // WAVE en RIFF
  { mime: "audio/webm", offset: 0, bytes: [0x1a, 0x45, 0xdf, 0xa3] }, // EBML
  { mime: "audio/mp4", offset: 4, bytes: [0x66, 0x74, 0x79, 0x70] },
];

export interface FileValidationResult {
  ok: boolean;
  detectedMime?: AllowedMimeType;
  error?: string;
}

/** Comprueba tamaño, tipo declarado y —sobre todo— contenido real. */
export function validateUploadedFile(
  buffer: Buffer | Uint8Array,
  declaredMime: string,
  fileName: string,
): FileValidationResult {
  const bytes = Buffer.from(buffer);

  if (bytes.length === 0) {
    return { ok: false, error: "El archivo está vacío." };
  }

  const isAudio = declaredMime.startsWith("audio/");
  const limit = isAudio ? MAX_AUDIO_SIZE_BYTES : MAX_FILE_SIZE_BYTES;
  if (bytes.length > limit) {
    return {
      ok: false,
      error: `El archivo supera el límite de ${Math.round(limit / 1024 / 1024)} MB.`,
    };
  }

  if (!ALLOWED_MIME_TYPES.includes(declaredMime as AllowedMimeType)) {
    return { ok: false, error: `Tipo de archivo no admitido: ${declaredMime}` };
  }

  const detected = MAGIC_SIGNATURES.find((signature) =>
    signature.bytes.every((byte, index) => bytes[signature.offset + index] === byte),
  );

  if (!detected) {
    return {
      ok: false,
      error:
        "El contenido del archivo no coincide con ningún formato admitido. Puede estar dañado o no ser el tipo que aparenta.",
    };
  }

  // HEIC/HEIF y MP4 comparten el contenedor 'ftyp': se acepta la equivalencia.
  const compatible =
    detected.mime === declaredMime ||
    (detected.mime === "image/heic" && declaredMime === "image/heif") ||
    (detected.mime === "audio/mp4" && declaredMime === "image/heic");

  if (!compatible && detected.mime !== declaredMime) {
    return {
      ok: false,
      error: `El archivo dice ser ${declaredMime} pero su contenido es ${detected.mime}.`,
    };
  }

  if (/\.(exe|bat|cmd|sh|js|mjs|php|html?|svg)$/i.test(fileName)) {
    return { ok: false, error: "Este tipo de archivo no se puede adjuntar." };
  }

  return { ok: true, detectedMime: detected.mime };
}

/** Nombre de archivo seguro: sin rutas, sin caracteres de control, acotado. */
export function safeFileName(raw: string): string {
  const base = raw.split(/[\\/]/).pop() ?? "documento";
  return sanitizeText(base, 120)
    .replace(/[^\w.\- ]/g, "_")
    .replace(/\.{2,}/g, ".")
    .replace(/^\.+/, "")
    .slice(0, 120) || "documento";
}
