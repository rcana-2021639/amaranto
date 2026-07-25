/**
 * Comprobación del extractor determinístico + su encadenamiento con el motor
 * de seguridad. Es el recorrido completo del caso real: foto de receta →
 * texto → datos estructurados → alerta crítica.
 *
 *   npx tsx scripts/smoke-extraction.mts
 */
import { analyzeDocumentDeterministically } from "../src/services/document-intelligence/deterministic.js";
import { compareWithHistory } from "../src/services/medical-comparison/index.js";
import { buildDemoPatientContext } from "../src/lib/demo-data/patient.js";
import {
  DEMO_ALLERGY_REPORT_TEXT,
  DEMO_PRESCRIPTION_OCR_TEXT,
} from "../src/lib/demo-data/consultation.js";

let failed = 0;
function check(label: string, condition: boolean, detail?: string) {
  if (!condition) failed++;
  console.log(`${condition ? "OK   " : "FALLA"} ${label}${detail ? ` — ${detail}` : ""}`);
}

console.log("\n=== Receta (OCR con errata en 'AMOXICILlNA') ===");
const rx = analyzeDocumentDeterministically(DEMO_PRESCRIPTION_OCR_TEXT);
check("clasifica como receta", rx.documentType === "PRESCRIPTION", rx.documentType);
check("extrae al menos un medicamento", rx.medications.length >= 1,
  rx.medications.map((m) => `${m.name} ${m.dose ?? ""} ${m.frequency ?? ""}`.trim()).join(" | "));
check(
  "reconoce amoxicilina pese a la errata",
  rx.medications.some((m) => /amoxicilina/i.test(m.name)),
);
const amox = rx.medications.find((m) => /amoxicilina/i.test(m.name));
check("extrae la dosis", amox?.dose === "500 mg", amox?.dose);
check("extrae la frecuencia", /8\s*horas/i.test(amox?.frequency ?? ""), amox?.frequency);
check("extrae la duración", /7\s*d/i.test(amox?.duration ?? ""), amox?.duration);
check("extrae el diagnóstico", rx.diagnoses.some((d) => /faringitis/i.test(d.name)),
  rx.diagnoses.map((d) => d.name).join(", "));
check("identifica a la profesional", /Elena/i.test(rx.providerName ?? ""), rx.providerName);
check("identifica la clínica", /rafael/i.test(rx.clinicName ?? ""), rx.clinicName);
check("lee la fecha", rx.documentDate === "2026-07-12", rx.documentDate);
check("exige revisión humana", rx.requiresHumanReview === true);
check("no se atribuye certeza", rx.confidence <= 0.85, `confianza = ${rx.confidence}`);

console.log("\n=== Informe de alergias 2023 ===");
const lab = analyzeDocumentDeterministically(DEMO_ALLERGY_REPORT_TEXT);
check("clasifica como laboratorio", lab.documentType === "LAB_RESULT", lab.documentType);
check(
  "extrae la alergia a penicilina",
  lab.allergies.some((a) => /penicilina/i.test(a.substance)),
  lab.allergies.map((a) => `${a.substance} (${a.severity ?? "sin gravedad"})`).join(", "),
);
check(
  "detecta que es grave",
  lab.allergies.some((a) => a.severity === "SEVERE"),
);
check("extrae el valor de IgE", lab.labResults.length >= 1,
  lab.labResults.map((r) => `${r.testName}: ${r.value} ${r.unit ?? ""}`).join(" | "));
check(
  "no confunde 'Paciente: Daniel Morales' con un estudio",
  !lab.labResults.some((r) => /paciente/i.test(r.testName)),
);

console.log("\n=== Encadenado: receta contra el historial de Daniel ===");
const context = buildDemoPatientContext(new Date("2026-07-24T12:00:00Z"));
const comparison = compareWithHistory({
  patientHistory: context,
  newRecord: {
    medications: rx.medications,
    diagnoses: rx.diagnoses,
    allergies: rx.allergies,
    labResults: rx.labResults,
    procedures: rx.procedures,
    recordedAt: rx.documentDate ?? new Date().toISOString(),
    origin: "DOCUMENT",
  },
});

check(
  "produce alerta CRÍTICA de alergia",
  comparison.alerts.some((a) => a.severity === "CRITICAL" && a.type === "ALLERGY_CONFLICT"),
);
check("marca que requiere revisión profesional", comparison.requiresProfessionalReview);
check(
  "relaciona el examen de alergia como registro pertinente",
  comparison.relatedRecords.some((r) => /penicilina/i.test(r.label)),
);
check(
  "genera preguntas y nunca más de cinco",
  comparison.suggestedQuestions.length > 0 && comparison.suggestedQuestions.length <= 5,
  `${comparison.suggestedQuestions.length} preguntas`,
);
console.log("\n   Preguntas sugeridas:");
comparison.suggestedQuestions.forEach((q, i) => console.log(`   ${i + 1}. ${q}`));

if (failed > 0) {
  console.error(`\n${failed} comprobación(es) fallida(s).\n`);
  process.exit(1);
}
console.log("\nExtracción y encadenado verificados.\n");
