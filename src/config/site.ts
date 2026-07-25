/**
 * Identidad de marca en un solo lugar.
 * Cambiar el nombre del producto no debería obligar a tocar 40 archivos.
 */
export const site = {
  name: "Amaranto",
  /** El amaranto es la flor que no se marchita — y es, literalmente, un tono púrpura. */
  tagline: "La memoria que te protege",
  promise:
    "Cuando no puedes recordar, explicar o hablar, tu historial habla por ti.",
  description:
    "Amaranto unifica tu historial médico disperso, te acompaña durante cada consulta y entrega la información crítica a quien te auxilie en una emergencia.",
  locale: "es-GT",
  url:
    process.env.NEXT_PUBLIC_APP_URL ??
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : "http://localhost:3000"),
} as const;

/**
 * Aviso legal transversal. Aparece en toda superficie donde el sistema
 * emite una observación clínica. No es decorativo: es el límite del producto.
 */
export const MEDICAL_DISCLAIMER =
  "Amaranto es una herramienta de apoyo y organización. No emite diagnósticos, no prescribe ni sustituye la evaluación de un profesional de la salud.";

export const CONSULTATION_CONSENT_NOTICE =
  "Amaranto solo escucha esta consulta con autorización explícita. No sustituye la evaluación médica.";

export const EMERGENCY_AUDIT_NOTICE =
  "Este acceso queda registrado con fecha, hora y origen. La información mostrada es la mínima necesaria para auxiliar a la persona.";
