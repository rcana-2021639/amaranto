/**
 * Comprobación del motor determinístico de seguridad medicamentosa.
 * Verifica el caso que da sentido al producto y varios vecinos que NO
 * deben disparar alerta, que es igual de importante.
 *
 *   npx tsx scripts/smoke-safety.mts
 */
import { evaluateMedication } from "../src/services/medication-safety/index.js";
import { buildDemoPatientContext } from "../src/lib/demo-data/patient.js";
import type { ExtractedMedication } from "../src/types/medical.js";

const context = buildDemoPatientContext(new Date("2026-07-24T12:00:00Z"));
let failed = 0;

function check(label: string, condition: boolean, detail?: string) {
  if (!condition) failed++;
  console.log(`${condition ? "OK   " : "FALLA"} ${label}${detail ? ` — ${detail}` : ""}`);
}

function med(partial: Partial<ExtractedMedication> & { name: string }): ExtractedMedication {
  return { confidence: 0.95, ...partial };
}

console.log("\n--- Caso principal: amoxicilina en paciente alérgico a penicilina ---");
const amox = evaluateMedication(
  med({ name: "Amoxicilina", dose: "500 mg", frequency: "cada 8 horas", duration: "7 días" }),
  context,
);
const critical = amox.filter((a) => a.severity === "CRITICAL");
check("genera al menos una alerta CRÍTICA", critical.length >= 1);
check(
  "la alerta es de tipo ALLERGY_CONFLICT",
  critical.some((a) => a.type === "ALLERGY_CONFLICT"),
);
check(
  "la alerta aporta evidencia del registro de alergia",
  critical.some((a) => a.evidence.some((e) => e.sourceType === "ALLERGY_RECORD")),
);
check(
  "la alerta NO diagnostica ni indica suspender",
  !critical.some((a) => /suspenda|deje de tomar|no tome/i.test(a.recommendedAction)),
);
check("toda alerta lleva descargo", amox.every((a) => a.disclaimer.length > 20));
console.log(`   → "${critical[0]?.title}"`);
console.log(`   → ${critical[0]?.description}`);

console.log("\n--- OCR con errata: 'AMOXICILlNA' (L mayúscula por i) ---");
const typo = evaluateMedication(
  med({ name: "AMOXICILlNA", dose: "500 mg", frequency: "cada 8 horas", duration: "7 dias" }),
  context,
);
check(
  "la errata sigue disparando la alerta crítica",
  typo.some((a) => a.severity === "CRITICAL" && a.type === "ALLERGY_CONFLICT"),
);

console.log("\n--- Cefalexina: reactividad cruzada, gravedad menor ---");
const cefa = evaluateMedication(
  med({ name: "Cefalexina", dose: "500 mg", frequency: "cada 6 horas", duration: "10 días" }),
  context,
);
const crossAlert = cefa.find((a) => a.type === "ALLERGY_CONFLICT");
check("señala reactividad cruzada", Boolean(crossAlert));
check(
  "pero NO como crítica (el riesgo real es menor)",
  crossAlert?.severity === "MEDIUM",
  `severidad = ${crossAlert?.severity}`,
);

console.log("\n--- Tramadol: contraindicado por epilepsia ---");
const tramadol = evaluateMedication(
  med({ name: "Tramadol", dose: "50 mg", frequency: "cada 8 horas", duration: "5 días" }),
  context,
);
check(
  "detecta la contraindicación por epilepsia",
  tramadol.some((a) => /epilepsia/i.test(a.title) || /epilepsia/i.test(a.description)),
);

console.log("\n--- Levetiracetam con dosis distinta a la registrada ---");
const lev = evaluateMedication(
  med({ name: "Levetiracetam", dose: "1000 mg", frequency: "cada 12 horas", duration: "continuo" }),
  context,
);
check(
  "detecta duplicado",
  lev.some((a) => a.type === "DUPLICATE_MEDICATION"),
);
check(
  "detecta discrepancia de dosis (500 mg vs 1000 mg)",
  lev.some((a) => a.type === "DOSE_MISMATCH"),
);

console.log("\n--- Levetiracetam idéntico: duplicado pero SIN discrepancia ---");
const levSame = evaluateMedication(
  med({ name: "Levetiracetam", dose: "500 mg", frequency: "c/12h", duration: "continuo" }),
  context,
);
check(
  "no inventa una discrepancia de dosis",
  !levSame.some((a) => a.type === "DOSE_MISMATCH"),
);
check(
  "reconoce 'c/12h' y 'Cada 12 horas' como la misma frecuencia",
  !levSame.some((a) => a.type === "FREQUENCY_MISMATCH"),
);

console.log("\n--- Paracetamol: seguro aquí, no debe alarmar ---");
const para = evaluateMedication(
  med({ name: "Paracetamol", dose: "500 mg", frequency: "cada 8 horas", duration: "3 días" }),
  context,
);
check(
  "no genera alertas críticas ni altas",
  !para.some((a) => a.severity === "CRITICAL" || a.severity === "HIGH"),
  `alertas: ${para.map((a) => a.type).join(", ") || "ninguna"}`,
);

console.log("\n--- Fármaco desconocido: debe admitir que no lo verificó ---");
const unknown = evaluateMedication(med({ name: "Zyxoprofeno" }), context);
check(
  "avisa de que no pudo verificarlo",
  unknown.some((a) => /no se pudo verificar/i.test(a.title)),
);

console.log("\n--- Receta sin duración ni frecuencia ---");
const vague = evaluateMedication(med({ name: "Azitromicina", dose: "500 mg" }), context);
check(
  "reclama la duración",
  vague.some((a) => a.type === "MISSING_DURATION"),
);
check(
  "reclama instrucciones claras",
  vague.some((a) => a.type === "AMBIGUOUS_INSTRUCTIONS"),
);

if (failed > 0) {
  console.error(`\n${failed} comprobación(es) fallida(s).\n`);
  process.exit(1);
}
console.log("\nMotor de seguridad verificado.\n");
