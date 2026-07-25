import { findDrugFamilies } from "@/lib/medical/drug-catalog";
import { compareWithHistory } from "@/services/medical-comparison";
import { sanitizeText } from "@/lib/security/validation";
import { MAX_SUGGESTED_QUESTIONS } from "@/types/consultation";
import type {
  ConsultationAnalysis,
  ConsultationMentionedMedication,
  ConsultationTranscriptChunk,
} from "@/types/consultation";
import type { PatientMedicalContext } from "@/types/medical";

/**
 * MedicalConsultationAssistantService.
 *
 * Analiza la transcripción mientras la consulta ocurre y la contrasta con el
 * historial. Corre entero en el cliente sobre reglas locales, sin enviar la
 * conversación a ningún servidor mientras se graba: durante una consulta
 * médica la latencia importa, y la privacidad más.
 *
 * El análisis es incremental — se reprocesa el texto acumulado en cada
 * fragmento nuevo — y usa el mismo motor de seguridad que los documentos, así
 * que una alerta de alergia se dispara igual venga de una receta escaneada o
 * de una frase dicha en voz alta.
 */

/* ==========================================================================
   Léxico clínico conversacional
   ========================================================================== */

const SYMPTOM_PATTERNS = [
  /\b(dolor(?:es)?\s+(?:de\s+)?[a-záéíóúñ]+)/gi,
  /\b(fiebre|calentura|temperatura alta)\b/gi,
  /\b(tos|congesti[oó]n|mocos|flema)\b/gi,
  /\b(n[aá]useas?|v[oó]mitos?|diarrea|estre[ñn]imiento)\b/gi,
  /\b(mareos?|v[eé]rtigo|desmayos?)\b/gi,
  /\b(cansancio|fatiga|debilidad)\b/gi,
  /\b(picaz[oó]n|comez[oó]n|ronchas|sarpullido|urticaria)\b/gi,
  /\b(falta de aire|dificultad para respirar|ahogo)\b/gi,
  /\b(inflamaci[oó]n|hinchaz[oó]n|inflamad[ao])\b/gi,
  /\b(insomnio|no puedo dormir)\b/gi,
];

const DIAGNOSIS_PATTERNS = [
  /\b(?:es|tiene|tienes|se trata de|parece)\s+(?:una?\s+)?((?:faringitis|amigdalitis|bronquitis|neumon[ií]a|gastritis|colitis|migra[ñn]a|infecci[oó]n\s+[a-záéíóúñ]+|s[ií]ndrome\s+[a-záéíóúñ]+|otitis|sinusitis|dermatitis|conjuntivitis|anemia|hipertensi[oó]n|diabetes)[a-záéíóúñ\s]{0,20})/gi,
  /\bdiagn[oó]stico\s+(?:es|de)\s+([a-záéíóúñ\s]{4,40})/gi,
];

const TEST_PATTERNS = [
  /\b(?:le\s+voy\s+a\s+(?:pedir|mandar|solicitar)|vamos\s+a\s+(?:pedir|hacer)|necesito\s+(?:un|una|unos|unas))\s+([a-záéíóúñ\s]{4,50})/gi,
  /\b(hemograma|radiograf[ií]a[a-záéíóúñ\s]{0,25}|ultrasonido[a-záéíóúñ\s]{0,25}|tomograf[ií]a[a-záéíóúñ\s]{0,25}|ex[aá]men de [a-záéíóúñ]+|cultivo[a-záéíóúñ\s]{0,20}|electrocardiograma|an[aá]lisis de sangre|prueba de [a-záéíóúñ]+)\b/gi,
];

const RESTRICTION_PATTERNS = [
  /\b(?:no\s+(?:puede|debe|tome|coma|consuma|haga)|evite|suspenda|deje de)\s+([a-záéíóúñ\s]{3,50})/gi,
];

const FOLLOWUP_PATTERNS = [
  /\b((?:regrese|vuelva|control|cita|revisi[oó]n)[a-záéíóúñ0-9\s]{3,50})/gi,
];

const DOSE_IN_SPEECH =
  /(\d+|un|una|dos|tres|cuatro|cinco|quinientos|mil|doscientos|cincuenta|cien)\s*(miligramos?|mg|gramos?|mililitros?|ml|unidades?)/i;

const FREQUENCY_IN_SPEECH =
  /cada\s+(ocho|doce|seis|cuatro|veinticuatro|dos|tres|\d+)\s*(horas?|d[ií]as?)/i;

const DURATION_IN_SPEECH =
  /(?:durante|por)\s+(siete|cinco|tres|diez|catorce|quince|veintiuno|treinta|\d+)\s*(d[ií]as?|semanas?|meses?)/i;

const NUMBER_WORDS: Record<string, string> = {
  un: "1", una: "1", dos: "2", tres: "3", cuatro: "4", cinco: "5", seis: "6",
  siete: "7", ocho: "8", diez: "10", doce: "12", catorce: "14", quince: "15",
  veintiuno: "21", veinticuatro: "24", treinta: "30", cincuenta: "50",
  cien: "100", doscientos: "200", quinientos: "500", mil: "1000",
};

function wordToNumber(word: string): string {
  return NUMBER_WORDS[word.toLowerCase()] ?? word;
}

/* ==========================================================================
   Extracción
   ========================================================================== */

/**
 * Busca fármacos del catálogo en el habla.
 *
 * Al dictarse en voz alta las dosis vienen en palabras ("quinientos
 * miligramos"), así que se normalizan a cifras: el motor de seguridad compara
 * dosis numéricas y "quinientos" no le sirve de nada.
 */
function extractMedications(
  chunks: ConsultationTranscriptChunk[],
): ConsultationMentionedMedication[] {
  const found = new Map<string, ConsultationMentionedMedication>();

  for (const chunk of chunks) {
    const words = chunk.text.split(/[\s,;.]+/).filter((word) => word.length >= 5);

    for (const word of words) {
      const matches = findDrugFamilies(word);
      if (matches.length === 0) continue;

      const canonical = matches[0].matchedMember;
      if (found.has(canonical)) continue;

      const doseMatch = chunk.text.match(DOSE_IN_SPEECH);
      const frequencyMatch = chunk.text.match(FREQUENCY_IN_SPEECH);
      const durationMatch = chunk.text.match(DURATION_IN_SPEECH);

      found.set(canonical, {
        name: canonical.charAt(0).toUpperCase() + canonical.slice(1),
        dose: doseMatch
          ? `${wordToNumber(doseMatch[1])} ${normalizeUnit(doseMatch[2])}`
          : undefined,
        frequency: frequencyMatch
          ? `cada ${wordToNumber(frequencyMatch[1])} ${frequencyMatch[2]}`
          : undefined,
        duration: durationMatch
          ? `${wordToNumber(durationMatch[1])} ${durationMatch[2]}`
          : undefined,
        chunkId: chunk.id,
      });
    }
  }

  return [...found.values()];
}

function normalizeUnit(unit: string): string {
  const lower = unit.toLowerCase();
  if (lower.startsWith("miligramo") || lower === "mg") return "mg";
  if (lower.startsWith("gramo")) return "g";
  if (lower.startsWith("mililitro") || lower === "ml") return "ml";
  if (lower.startsWith("unidad")) return "UI";
  return unit;
}

function collect(text: string, patterns: RegExp[], maxLength = 60): string[] {
  const results = new Set<string>();
  for (const pattern of patterns) {
    pattern.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(text)) !== null) {
      const value = sanitizeText(match[1] ?? match[0], maxLength)
        .replace(/[.,;]+$/, "")
        .trim()
        .toLowerCase();
      if (value.length >= 3) results.add(value);
    }
  }
  return [...results].map((value) => value.charAt(0).toUpperCase() + value.slice(1));
}

/* ==========================================================================
   Análisis incremental
   ========================================================================== */

export function analyzeConsultation(
  chunks: ConsultationTranscriptChunk[],
  context: PatientMedicalContext,
): ConsultationAnalysis {
  // Los fragmentos provisionales del reconocimiento de voz aún cambian:
  // analizarlos produciría alertas que aparecen y desaparecen solas.
  const settled = chunks.filter((chunk) => !chunk.interim);
  const fullText = settled.map((chunk) => chunk.text).join(" ");
  const doctorText = settled
    .filter((chunk) => chunk.speaker === "DOCTOR")
    .map((chunk) => chunk.text)
    .join(" ");
  const patientText = settled
    .filter((chunk) => chunk.speaker === "PATIENT" || chunk.speaker === "COMPANION")
    .map((chunk) => chunk.text)
    .join(" ");

  const medicationsMentioned = extractMedications(settled);

  // Los síntomas los cuenta el paciente; los diagnósticos y estudios los
  // enuncia el profesional. Separar por hablante reduce mucho el ruido.
  const symptoms = collect(patientText || fullText, SYMPTOM_PATTERNS);
  const diagnosesMentioned = collect(doctorText || fullText, DIAGNOSIS_PATTERNS);
  const testsRequested = collect(doctorText || fullText, TEST_PATTERNS);
  const restrictions = collect(doctorText || fullText, RESTRICTION_PATTERNS);
  const followUpPlan = collect(doctorText || fullText, FOLLOWUP_PATTERNS);

  const comparison = compareWithHistory({
    patientHistory: context,
    newRecord: {
      medications: medicationsMentioned.map((med) => ({
        name: med.name,
        dose: med.dose,
        frequency: med.frequency,
        duration: med.duration,
        confidence: 0.75,
      })),
      diagnoses: diagnosesMentioned.map((name) => ({ name, confidence: 0.6 })),
      allergies: [],
      labResults: [],
      procedures: [],
      recordedAt: new Date().toISOString(),
      origin: "CONSULTATION",
    },
  });

  // Las alertas de la consulta apuntan al fragmento donde se dijo la frase:
  // así la interfaz puede resaltar la evidencia dentro de la transcripción.
  const alerts = comparison.alerts.map((alert) => {
    const related = medicationsMentioned.find((med) =>
      alert.description.toLowerCase().includes(med.name.toLowerCase()),
    );
    if (!related?.chunkId) return alert;
    const chunk = settled.find((item) => item.id === related.chunkId);
    return {
      ...alert,
      evidence: [
        ...alert.evidence,
        {
          sourceType: "CONSULTATION_TRANSCRIPT",
          sourceId: related.chunkId,
          label: "Momento de la consulta en que se mencionó",
          excerpt: chunk?.text,
        },
      ],
    };
  });

  const unresolvedQuestions = detectUnresolvedQuestions(settled);

  return {
    symptoms,
    diagnosesMentioned,
    medicationsMentioned,
    testsRequested,
    proceduresMentioned: [],
    recommendations: collect(doctorText || fullText, [
      /\b((?:le recomiendo|debe|tiene que|procure|trate de)\s+[a-záéíóúñ\s]{4,60})/gi,
    ]),
    followUpPlan,
    restrictions,
    unresolvedQuestions,
    alerts,
    suggestedQuestions: comparison.suggestedQuestions.slice(0, MAX_SUGGESTED_QUESTIONS),
    summary: buildRunningSummary(diagnosesMentioned, medicationsMentioned, symptoms),
    analyzedChunkCount: settled.length,
    engine: "DETERMINISTIC",
  };
}

/**
 * Preguntas del paciente que no recibieron respuesta.
 *
 * Heurística deliberadamente simple: una pregunta del paciente a la que no
 * sigue ninguna intervención del profesional. Prefiere quedarse corta a
 * inventar dudas que nadie planteó.
 */
function detectUnresolvedQuestions(chunks: ConsultationTranscriptChunk[]): string[] {
  const unresolved: string[] = [];

  chunks.forEach((chunk, index) => {
    if (chunk.speaker !== "PATIENT" && chunk.speaker !== "COMPANION") return;
    if (!/\?|¿/.test(chunk.text)) return;

    const answered = chunks
      .slice(index + 1, index + 3)
      .some((next) => next.speaker === "DOCTOR" && next.text.trim().length > 15);

    if (!answered) unresolved.push(sanitizeText(chunk.text, 160));
  });

  return unresolved;
}

function buildRunningSummary(
  diagnoses: string[],
  medications: ConsultationMentionedMedication[],
  symptoms: string[],
): string {
  if (diagnoses.length === 0 && medications.length === 0 && symptoms.length === 0) {
    return "Aún no se ha detectado información clínica en la conversación.";
  }

  const parts: string[] = [];
  if (symptoms.length > 0) parts.push(`Síntomas mencionados: ${symptoms.slice(0, 4).join(", ")}.`);
  if (diagnoses.length > 0) parts.push(`Diagnóstico comunicado: ${diagnoses[0]}.`);
  if (medications.length > 0) {
    parts.push(
      `Tratamiento indicado: ${medications
        .map((med) => [med.name, med.dose, med.frequency, med.duration].filter(Boolean).join(" "))
        .join("; ")}.`,
    );
  }
  return parts.join(" ");
}
