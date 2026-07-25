/**
 * Comprobación del Modo Consulta sobre el guion de la consulta de ejemplo.
 *   npx tsx scripts/smoke-consultation.mts
 */
import { analyzeConsultation } from "../src/services/consultation-assistant/index.js";
import { buildDemoPatientContext } from "../src/lib/demo-data/patient.js";
import { DEMO_CONSULTATION_SCRIPT } from "../src/lib/demo-data/consultation.js";
import type { ConsultationTranscriptChunk } from "../src/types/consultation.js";

let failed = 0;
function check(label: string, condition: boolean, detail?: string) {
  if (!condition) failed++;
  console.log(`${condition ? "OK   " : "FALLA"} ${label}${detail ? ` — ${detail}` : ""}`);
}

const context = buildDemoPatientContext(new Date("2026-07-24T12:00:00Z"));

const chunks: ConsultationTranscriptChunk[] = DEMO_CONSULTATION_SCRIPT.map((line, index) => ({
  id: `chunk-${index}`,
  sessionId: "smoke",
  speaker: line.speaker,
  text: line.text,
  timestamp: line.at,
  interim: false,
  editedByUser: false,
}));

console.log("\n=== Análisis de la consulta completa ===");
const analysis = analyzeConsultation(chunks, context);

check("detecta amoxicilina", analysis.medicationsMentioned.some((m) => /amoxicilina/i.test(m.name)),
  analysis.medicationsMentioned.map((m) => `${m.name} ${m.dose ?? ""} ${m.frequency ?? ""} ${m.duration ?? ""}`.trim()).join(" | "));

const amox = analysis.medicationsMentioned.find((m) => /amoxicilina/i.test(m.name));
check("convierte 'quinientos miligramos' a cifra", amox?.dose === "500 mg", amox?.dose);
check("convierte 'cada ocho horas' a cifra", /cada 8 horas/i.test(amox?.frequency ?? ""), amox?.frequency);
check("convierte 'siete días' a cifra", /^7 d/i.test(amox?.duration ?? ""), amox?.duration);

check("detecta el diagnóstico", analysis.diagnosesMentioned.some((d) => /faringitis/i.test(d)),
  analysis.diagnosesMentioned.join(", "));
check("detecta síntomas del paciente", analysis.symptoms.length > 0, analysis.symptoms.join(", "));

check("produce alerta CRÍTICA de alergia",
  analysis.alerts.some((a) => a.severity === "CRITICAL" && a.type === "ALLERGY_CONFLICT"));
check("la alerta cita el momento de la consulta",
  analysis.alerts.some((a) => a.evidence.some((e) => e.sourceType === "CONSULTATION_TRANSCRIPT")));
check("la alerta también cita el examen de 2023",
  analysis.alerts.some((a) => a.evidence.some((e) => e.sourceType === "ALLERGY_RECORD")));
check("genera preguntas sugeridas (máx. 5)",
  analysis.suggestedQuestions.length > 0 && analysis.suggestedQuestions.length <= 5,
  `${analysis.suggestedQuestions.length}`);
check("ninguna alerta indica suspender tratamiento",
  !analysis.alerts.some((a) => /suspenda su|deje de tomar/i.test(a.recommendedAction)));

console.log("\n=== Análisis incremental: solo los 4 primeros fragmentos ===");
const partial = analyzeConsultation(chunks.slice(0, 4), context);
check("ya detecta amoxicilina antes de terminar la consulta",
  partial.medicationsMentioned.some((m) => /amoxicilina/i.test(m.name)));
check("ya dispara la alerta crítica en tiempo real",
  partial.alerts.some((a) => a.severity === "CRITICAL"));
check("informa cuántos fragmentos lleva analizados", partial.analyzedChunkCount === 4);

console.log("\n=== Fragmentos provisionales ===");
const withInterim = analyzeConsultation(
  [...chunks.slice(0, 3), { ...chunks[3], id: "interim", interim: true }],
  context,
);
check("ignora los fragmentos aún no confirmados por el reconocedor",
  !withInterim.medicationsMentioned.some((m) => /amoxicilina/i.test(m.name)));

console.log(`\n   Resumen: ${analysis.summary}`);

if (failed > 0) {
  console.error(`\n${failed} comprobación(es) fallida(s).\n`);
  process.exit(1);
}
console.log("\nModo Consulta verificado.\n");
