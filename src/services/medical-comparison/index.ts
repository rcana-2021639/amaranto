import { normalizeConditionName, normalizeDrugName } from "@/lib/medical/drug-catalog";
import { evaluateMedications } from "@/services/medication-safety";
import { sortAlerts } from "@/types/alerts";
import type {
  MedicalContradiction,
  MedicalDuplicate,
  MedicalHistoryComparisonInput,
  MedicalHistoryComparisonResult,
  MedicalSafetyAlert,
  RelatedMedicalRecord,
} from "@/types/alerts";
import { MAX_SUGGESTED_QUESTIONS } from "@/types/consultation";

/**
 * Compara un registro nuevo (receta, consulta o entrada manual) con el
 * historial existente.
 *
 * Se apoya en el motor de seguridad para las alertas y añade lo que este no
 * cubre: duplicados, contradicciones de diagnóstico, cambios relevantes en
 * laboratorio, y — quizá lo más útil del producto — las preguntas concretas
 * que el paciente debería hacer antes de salir del consultorio.
 */
export function compareWithHistory(
  input: MedicalHistoryComparisonInput,
): MedicalHistoryComparisonResult {
  const { patientHistory, newRecord } = input;

  const alerts = sortAlerts(evaluateMedications(newRecord.medications, patientHistory));
  const duplicates = findDuplicates(input);
  const contradictions = findContradictions(input);
  const relatedRecords = findRelatedRecords(input);
  const labAlerts = compareLabResults(input);

  const allAlerts = sortAlerts([...alerts, ...labAlerts]);

  return {
    alerts: allAlerts,
    duplicates,
    contradictions,
    relatedRecords,
    suggestedQuestions: buildSuggestedQuestions(allAlerts, input),
    requiresProfessionalReview:
      allAlerts.some((alert) => alert.severity === "CRITICAL" || alert.severity === "HIGH") ||
      contradictions.length > 0,
  };
}

/* ==========================================================================
   Duplicados
   ========================================================================== */

function findDuplicates(input: MedicalHistoryComparisonInput): MedicalDuplicate[] {
  const { patientHistory, newRecord } = input;
  const duplicates: MedicalDuplicate[] = [];

  for (const incoming of newRecord.medications) {
    const incomingName = normalizeDrugName(incoming.name);
    for (const existing of patientHistory.medications) {
      const existingName = existing.normalizedName || normalizeDrugName(existing.name);
      const similarity = nameSimilarity(incomingName, existingName);
      if (similarity < 0.82) continue;
      duplicates.push({
        id: `dup-med-${existing.id}`,
        kind: "MEDICATION",
        label: existing.name,
        existingRecordId: existing.id,
        incomingLabel: incoming.name,
        similarity: Number(similarity.toFixed(2)),
      });
    }
  }

  for (const incoming of newRecord.diagnoses) {
    const incomingName = normalizeConditionName(incoming.name);
    for (const existing of patientHistory.conditions) {
      const existingName = existing.normalizedName || normalizeConditionName(existing.name);
      const similarity = nameSimilarity(incomingName, existingName);
      if (similarity < 0.85) continue;
      duplicates.push({
        id: `dup-dx-${existing.id}`,
        kind: "DIAGNOSIS",
        label: existing.name,
        existingRecordId: existing.id,
        incomingLabel: incoming.name,
        similarity: Number(similarity.toFixed(2)),
      });
    }
  }

  return duplicates;
}

/* ==========================================================================
   Contradicciones
   ========================================================================== */

function findContradictions(input: MedicalHistoryComparisonInput): MedicalContradiction[] {
  const { patientHistory, newRecord } = input;
  const contradictions: MedicalContradiction[] = [];

  for (const incoming of newRecord.medications) {
    const incomingName = normalizeDrugName(incoming.name);
    const existing = patientHistory.medications.find(
      (med) => (med.normalizedName || normalizeDrugName(med.name)) === incomingName,
    );
    if (!existing) continue;

    if (incoming.dose && existing.dose && incoming.dose.trim() !== existing.dose.trim()) {
      contradictions.push({
        id: `contra-dose-${existing.id}`,
        kind: "DOSE",
        description: `La dosis de ${existing.name} no coincide con la registrada.`,
        previousValue: existing.dose,
        incomingValue: incoming.dose,
        previousRecordId: existing.id,
      });
    }

    if (existing.status === "SUSPENDED") {
      contradictions.push({
        id: `contra-status-${existing.id}`,
        kind: "STATUS",
        description: `${existing.name} figura como suspendido y vuelve a aparecer.`,
        previousValue: "Suspendido",
        incomingValue: "Recetado nuevamente",
        previousRecordId: existing.id,
      });
    }
  }

  // Un diagnóstico marcado como resuelto que reaparece merece una pregunta,
  // no una alerta: puede ser una recaída legítima.
  for (const incoming of newRecord.diagnoses) {
    const incomingName = normalizeConditionName(incoming.name);
    const existing = patientHistory.conditions.find(
      (condition) =>
        (condition.normalizedName || normalizeConditionName(condition.name)) === incomingName &&
        condition.status === "RESOLVED",
    );
    if (!existing) continue;
    contradictions.push({
      id: `contra-dx-${existing.id}`,
      kind: "DIAGNOSIS",
      description: `${existing.name} constaba como resuelto y vuelve a mencionarse.`,
      previousValue: "Resuelto",
      incomingValue: "Mencionado nuevamente",
      previousRecordId: existing.id,
    });
  }

  // Fecha del documento posterior a hoy: casi siempre es un OCR mal leído.
  const recordedAt = Date.parse(newRecord.recordedAt);
  if (!Number.isNaN(recordedAt) && recordedAt > Date.now() + 86_400_000) {
    contradictions.push({
      id: "contra-date-future",
      kind: "DATE",
      description: "La fecha detectada en el documento es posterior a hoy.",
      previousValue: new Date().toLocaleDateString("es-GT"),
      incomingValue: new Date(recordedAt).toLocaleDateString("es-GT"),
    });
  }

  return contradictions;
}

/* ==========================================================================
   Registros relacionados y laboratorio
   ========================================================================== */

function findRelatedRecords(input: MedicalHistoryComparisonInput): RelatedMedicalRecord[] {
  const { patientHistory, newRecord } = input;
  const related: RelatedMedicalRecord[] = [];

  // Toda alergia grave es relevante ante cualquier receta: es el registro que
  // el paciente necesita tener a mano para preguntar.
  if (newRecord.medications.length > 0) {
    for (const allergy of patientHistory.allergies) {
      if (allergy.severity !== "SEVERE" && allergy.severity !== "LIFE_THREATENING") continue;
      related.push({
        id: allergy.id,
        recordType: "ALLERGY",
        label: `Alergia a ${allergy.substance}`,
        date: allergy.diagnosedAt,
        relevance: "Alergia grave registrada. Relevante ante cualquier medicamento nuevo.",
      });
    }
  }

  for (const condition of patientHistory.conditions) {
    if (!condition.criticalForEmergency || condition.status !== "ACTIVE") continue;
    related.push({
      id: condition.id,
      recordType: "CONDITION",
      label: condition.name,
      date: condition.diagnosedAt,
      relevance: "Diagnóstico activo que puede condicionar el tratamiento.",
    });
  }

  return related;
}

/** Cambio relevante entre el último y el penúltimo valor de un mismo estudio. */
function compareLabResults(input: MedicalHistoryComparisonInput): MedicalSafetyAlert[] {
  const { patientHistory, newRecord } = input;
  const alerts: MedicalSafetyAlert[] = [];

  for (const incoming of newRecord.labResults) {
    const normalized = normalizeConditionName(incoming.testName);
    const history = patientHistory.labResults
      .filter((lab) => lab.normalizedTestName === normalized)
      .sort((a, b) => Date.parse(b.measuredAt ?? "") - Date.parse(a.measuredAt ?? ""));

    const previous = history[0];
    if (!previous?.numericValue) continue;

    const incomingValue = Number(String(incoming.value ?? "").replace(",", "."));
    if (!Number.isFinite(incomingValue)) continue;

    const delta = incomingValue - previous.numericValue;
    const relativeChange = Math.abs(delta) / Math.abs(previous.numericValue);
    if (relativeChange < 0.2) continue;

    alerts.push({
      id: `alert-lab-${normalized}-${Date.now()}`,
      type: "LAB_TREND_CHANGE",
      severity: incoming.status === "HIGH" || incoming.status === "LOW" ? "MEDIUM" : "LOW",
      intervention: "INFORMATION",
      title: `Cambio relevante en ${incoming.testName}`,
      description: `El valor pasó de ${previous.value}${previous.unit ? ` ${previous.unit}` : ""} (${formatDate(previous.measuredAt)}) a ${incoming.value}${incoming.unit ? ` ${incoming.unit}` : ""}.`,
      evidence: [
        {
          sourceType: "LAB_RESULT",
          sourceId: previous.id,
          sourceDate: previous.measuredAt,
          excerpt: `${previous.testName}: ${previous.value} ${previous.unit ?? ""}`.trim(),
          label: "Resultado anterior",
        },
      ],
      recommendedAction: "Comente este cambio con su médico en la próxima consulta.",
      disclaimer:
        "Esta observación es informativa y debe ser interpretada por un profesional de la salud.",
      deterministic: true,
      detectedAt: new Date().toISOString(),
      acknowledgement: { state: "PENDING" },
    });
  }

  return alerts;
}

/* ==========================================================================
   Preguntas sugeridas
   ========================================================================== */

/**
 * Convierte alertas en preguntas que el paciente pueda leer en voz alta.
 * Se limitan a cinco: pasada esa cifra, la experiencia demuestra que no se
 * hace ninguna.
 */
export function buildSuggestedQuestions(
  alerts: MedicalSafetyAlert[],
  input: MedicalHistoryComparisonInput,
): string[] {
  const questions: string[] = [];
  const { patientHistory, newRecord } = input;

  for (const alert of alerts) {
    switch (alert.type) {
      case "ALLERGY_CONFLICT": {
        const allergy = patientHistory.allergies[0];
        questions.push(
          `Tengo registrada una alergia ${allergy ? `grave a ${allergy.substance.toLowerCase()}` : "grave"}. ¿Este medicamento está relacionado y es seguro para mí?`,
          "¿Existe una alternativa que no pertenezca a la misma familia?",
        );
        break;
      }
      case "DUPLICATE_MEDICATION":
        questions.push(
          "¿Este medicamento reemplaza al que ya tomaba o debo tomar los dos?",
          "¿Debo suspender mi tratamiento actual?",
        );
        break;
      case "MEDICATION_INTERACTION":
        questions.push("¿Es seguro tomar ambos medicamentos juntos?");
        break;
      case "DOSE_MISMATCH":
        questions.push("¿Cuál es la dosis correcta a partir de hoy, la nueva o la anterior?");
        break;
      case "FREQUENCY_MISMATCH":
        questions.push("¿Cada cuántas horas debo tomarlo exactamente?");
        break;
      case "SUSPENDED_MEDICATION_REPRESCRIBED":
        questions.push("¿Por qué se había suspendido este medicamento y por qué lo retomamos?");
        break;
      case "MISSING_DURATION":
        questions.push("¿Durante cuántos días debo tomarlo?");
        break;
      case "MISSING_CRITICAL_CONTEXT":
        questions.push("¿Esta recomendación cambia por mi diagnóstico previo?");
        break;
      case "AMBIGUOUS_INSTRUCTIONS":
        questions.push("¿Puede anotarme la dosis exacta y el horario?");
        break;
      case "LAB_TREND_CHANGE":
        questions.push("¿Necesito repetir este examen?");
        break;
      default:
        break;
    }
  }

  // Preguntas de cierre que casi siempre valen la pena.
  if (newRecord.medications.length > 0) {
    questions.push("¿Qué efectos secundarios requieren atención inmediata?");
  }
  questions.push("¿Qué debo hacer si los síntomas empeoran?", "¿Cuándo debo regresar a control?");

  return [...new Set(questions)].slice(0, MAX_SUGGESTED_QUESTIONS);
}

/* ==========================================================================
   Utilidades
   ========================================================================== */

/** Similitud 0–1 basada en solapamiento de trigramas. Robusta ante erratas. */
function nameSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const trigrams = (value: string) => {
    const padded = `  ${value} `;
    const set = new Set<string>();
    for (let i = 0; i < padded.length - 2; i++) set.add(padded.slice(i, i + 3));
    return set;
  };
  const setA = trigrams(a);
  const setB = trigrams(b);
  let shared = 0;
  for (const gram of setA) if (setB.has(gram)) shared++;
  return (2 * shared) / (setA.size + setB.size);
}

function formatDate(isoDate?: string): string {
  if (!isoDate) return "fecha desconocida";
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString("es-GT", { year: "numeric", month: "short", day: "numeric" });
}
