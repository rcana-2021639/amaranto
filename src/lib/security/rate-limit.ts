import "server-only";
import { db } from "@/lib/db";
import { pseudonymize } from "@/lib/security/crypto";

/**
 * CAPA 2 · Control de frecuencia y abuso.
 *
 * Ventana deslizante persistida en Postgres. La persistencia importa: en
 * Vercel cada invocación puede caer en una instancia distinta, así que un
 * contador en memoria se reinicia solo y no limita nada. La memoria se usa
 * únicamente como caché de bloqueos ya decididos, para ahorrar viajes.
 *
 * Los sujetos se seudonimizan antes de guardarse: se puede detectar que
 * "alguien" está probando 300 identificadores de emergencia sin registrar
 * quién es ese alguien.
 */

export interface RateLimitPolicy {
  /** Etiqueta del ámbito: "login", "emergency-scan", "upload"… */
  scope: string;
  /** Peticiones permitidas dentro de la ventana. */
  limit: number;
  /** Tamaño de la ventana en segundos. */
  windowSeconds: number;
  /**
   * Al superar el límite repetidamente, el bloqueo crece:
   * 1 min, 5 min, 30 min, 2 h, 12 h. Frena la fuerza bruta sin castigar
   * de por vida a quien se equivocó de contraseña dos veces.
   */
  progressiveBlock?: boolean;
}

export const POLICIES = {
  /** Inicio de sesión: el objetivo clásico de fuerza bruta. */
  login: { scope: "login", limit: 5, windowSeconds: 300, progressiveBlock: true },
  /** Registro: frena la creación masiva de cuentas. */
  signup: { scope: "signup", limit: 3, windowSeconds: 3600, progressiveBlock: true },
  /** Recuperación de contraseña. */
  passwordReset: { scope: "password-reset", limit: 3, windowSeconds: 3600, progressiveBlock: true },
  /**
   * Escaneo de QR de emergencia. Es el más delicado: tiene que ser
   * permisivo con un rescatista real (que puede recargar varias veces con
   * malas manos y peor señal) y duro con quien enumera identificadores.
   */
  emergencyScan: { scope: "emergency-scan", limit: 30, windowSeconds: 600, progressiveBlock: true },
  /** Identificador de emergencia inexistente: señal fuerte de enumeración. */
  emergencyMiss: { scope: "emergency-miss", limit: 5, windowSeconds: 600, progressiveBlock: true },
  /** Subida de documentos. */
  upload: { scope: "upload", limit: 20, windowSeconds: 600 },
  /** Llamadas al proveedor de IA: protege también el presupuesto. */
  aiAnalysis: { scope: "ai-analysis", limit: 30, windowSeconds: 3600 },
  /** Escritura general de la API. */
  mutation: { scope: "mutation", limit: 120, windowSeconds: 60 },
} as const satisfies Record<string, RateLimitPolicy>;

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  /** Segundos hasta que se pueda reintentar. */
  retryAfterSeconds: number;
  limit: number;
}

const BLOCK_STEPS_SECONDS = [60, 300, 1800, 7200, 43_200];

/** Caché local de bloqueos vigentes: evita ir a la base por peticiones ya vetadas. */
const blockCache = new Map<string, number>();

function cacheKey(scope: string, subject: string): string {
  return `${scope}:${subject}`;
}

/**
 * Consume una unidad de cuota.
 *
 * Si la base de datos no responde se permite la petición (`fail open`). Es una
 * decisión consciente: este producto se usa en emergencias, y dejar a un
 * rescatista fuera del historial de un inconsciente porque el limitador tuvo
 * un problema es peor que aceptar tráfico de más durante unos segundos.
 * El intento fallido queda registrado.
 */
export async function consumeRateLimit(
  policy: RateLimitPolicy,
  rawSubject: string,
): Promise<RateLimitResult> {
  const subject = pseudonymize(rawSubject);
  const key = cacheKey(policy.scope, subject);

  const cachedBlockUntil = blockCache.get(key);
  if (cachedBlockUntil && cachedBlockUntil > Date.now()) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.ceil((cachedBlockUntil - Date.now()) / 1000),
      limit: policy.limit,
    };
  }

  const windowMs = policy.windowSeconds * 1000;
  const windowStart = new Date(Math.floor(Date.now() / windowMs) * windowMs);

  try {
    const bucket = await db.rateLimitBucket.upsert({
      where: { key_windowStart: { key, windowStart } },
      create: { key, windowStart, count: 1 },
      update: { count: { increment: 1 } },
    });

    if (bucket.blockedUntil && bucket.blockedUntil > new Date()) {
      blockCache.set(key, bucket.blockedUntil.getTime());
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.ceil((bucket.blockedUntil.getTime() - Date.now()) / 1000),
        limit: policy.limit,
      };
    }

    if (bucket.count <= policy.limit) {
      return {
        allowed: true,
        remaining: policy.limit - bucket.count,
        retryAfterSeconds: 0,
        limit: policy.limit,
      };
    }

    // Límite superado.
    let retryAfterSeconds = Math.ceil((windowStart.getTime() + windowMs - Date.now()) / 1000);

    if (policy.progressiveBlock) {
      const strikes = Math.min(bucket.strikes + 1, BLOCK_STEPS_SECONDS.length);
      const blockSeconds = BLOCK_STEPS_SECONDS[strikes - 1];
      const blockedUntil = new Date(Date.now() + blockSeconds * 1000);

      await db.rateLimitBucket.update({
        where: { id: bucket.id },
        data: { strikes, blockedUntil },
      });

      blockCache.set(key, blockedUntil.getTime());
      retryAfterSeconds = blockSeconds;
    }

    return { allowed: false, remaining: 0, retryAfterSeconds, limit: policy.limit };
  } catch (error) {
    console.error("[rate-limit] fallo al consultar la cuota, se permite la petición", error);
    return { allowed: true, remaining: policy.limit, retryAfterSeconds: 0, limit: policy.limit };
  }
}

/** Reinicia la cuota tras un evento legítimo (por ejemplo, un login correcto). */
export async function resetRateLimit(policy: RateLimitPolicy, rawSubject: string): Promise<void> {
  const key = cacheKey(policy.scope, pseudonymize(rawSubject));
  blockCache.delete(key);
  try {
    await db.rateLimitBucket.deleteMany({ where: { key } });
  } catch (error) {
    console.error("[rate-limit] no se pudo reiniciar la cuota", error);
  }
}

/** Limpieza de ventanas vencidas. Pensado para un cron diario. */
export async function purgeExpiredBuckets(olderThanHours = 48): Promise<number> {
  const cutoff = new Date(Date.now() - olderThanHours * 3600 * 1000);
  const result = await db.rateLimitBucket.deleteMany({
    where: { windowStart: { lt: cutoff }, OR: [{ blockedUntil: null }, { blockedUntil: { lt: new Date() } }] },
  });
  return result.count;
}

/** Extrae la IP del cliente respetando las cabeceras que pone Vercel. */
export function clientIpFrom(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]!.trim();
  return headers.get("x-real-ip") ?? headers.get("cf-connecting-ip") ?? "unknown";
}
