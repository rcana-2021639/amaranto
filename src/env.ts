import { z } from "zod";

/**
 * Validación de entorno en el arranque.
 *
 * Un secreto ausente o corto no debe descubrirse cuando un paciente sube su
 * primera receta: debe reventar el build. Esto es, en la práctica, la primera
 * línea de defensa — evita desplegar con cifrado desactivado por accidente.
 */

const serverSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),

  DATABASE_URL: z.string().url({ message: "DATABASE_URL debe ser una URL de conexión válida" }),

  /** Clave maestra de cifrado de campos: 32 bytes en base64. */
  PHI_ENCRYPTION_KEY: z
    .string()
    .refine(
      (value) => {
        try {
          return Buffer.from(value, "base64").length === 32;
        } catch {
          return false;
        }
      },
      { message: "PHI_ENCRYPTION_KEY debe ser exactamente 32 bytes codificados en base64" },
    ),

  /** Sal del hash de identificadores en la auditoría (nunca se registran datos crudos). */
  AUDIT_HASH_SALT: z.string().min(32, "AUDIT_HASH_SALT debe tener al menos 32 caracteres"),

  AUTH_SECRET: z.string().min(32, "AUTH_SECRET debe tener al menos 32 caracteres"),
  AUTH_URL: z.string().url().optional(),

  /** Opcional: sin ella el sistema funciona con el motor determinístico. */
  ANTHROPIC_API_KEY: z.string().startsWith("sk-ant-").optional(),

  BLOB_READ_WRITE_TOKEN: z.string().optional(),

  /** Dominio para el que se emiten y validan las passkeys. */
  PASSKEY_RP_ID: z.string().default("localhost"),
  PASSKEY_RP_NAME: z.string().default("Amaranto"),
});

const clientSchema = z.object({
  NEXT_PUBLIC_APP_URL: z.string().url().optional(),
});

type ServerEnv = z.infer<typeof serverSchema>;
type ClientEnv = z.infer<typeof clientSchema>;

function formatIssues(error: z.ZodError): string {
  return error.issues.map((issue) => `  · ${issue.path.join(".")}: ${issue.message}`).join("\n");
}

let cachedServerEnv: ServerEnv | null = null;

/**
 * Acceso al entorno del servidor. Se valida una sola vez y se memoriza.
 * Llamarlo desde el cliente es un error de programación, no de configuración.
 */
export function serverEnv(): ServerEnv {
  if (typeof window !== "undefined") {
    throw new Error("serverEnv() no puede usarse en el cliente.");
  }
  if (cachedServerEnv) return cachedServerEnv;

  const parsed = serverSchema.safeParse(process.env);
  if (!parsed.success) {
    throw new Error(
      `Configuración de entorno inválida:\n${formatIssues(parsed.error)}\n\n` +
        "Revise .env.example y complete las variables faltantes.",
    );
  }

  cachedServerEnv = parsed.data;
  return cachedServerEnv;
}

export const clientEnv: ClientEnv = clientSchema.parse({
  NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
});

/** `true` cuando hay proveedor de IA configurado. La interfaz lo dice sin adornos. */
export function isAiEnabled(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}
