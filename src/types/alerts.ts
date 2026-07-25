import type { MedicalRecordCandidate, PatientMedicalContext } from "./medical";

/**
 * Alertas de seguridad clínica.
 *
 * El límite que define al producto: una alerta **señala**, nunca **concluye**.
 * Por eso `disclaimer` y `recommendedAction` son obligatorios, y `evidence`
 * no admite estar vacío en la práctica: si el sistema no puede enseñar de
 * dónde salió la sospecha, no debería estar molestando al usuario.
 */

export type MedicalAlertType =
  | "ALLERGY_CONFLICT"
  | "MEDICATION_INTERACTION"
  | "DUPLICATE_MEDICATION"
  | "DOSE_MISMATCH"
  | "FREQUENCY_MISMATCH"
  | "SUSPENDED_MEDICATION_REPRESCRIBED"
  | "DIAGNOSIS_CONTRADICTION"
  | "MISSING_CRITICAL_CONTEXT"
  | "DOCUMENT_INCONSISTENCY"
  | "DOCUMENT_BELONGS_TO_ANOTHER_PERSON"
  | "INCOHERENT_DATE"
  | "MISSING_DURATION"
  | "AMBIGUOUS_INSTRUCTIONS"
  | "LAB_TREND_CHANGE"
  | "REQUIRES_CONFIRMATION";

export type AlertSeverity = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";

/**
 * Cómo debe comportarse la interfaz ante la alerta. Separado de `severity`
 * porque el nivel de riesgo y la manera de interrumpir son cosas distintas:
 * una alerta puede ser grave y aun así no deber interrumpir una consulta.
 */
export type AlertIntervention = "INFORMATION" | "WARNING" | "CRITICAL";

export interface AlertEvidence {
  sourceType: string;
  sourceId: string;
  sourceDate?: string;
  /** Fragmento literal del documento o la transcripción. Sin parafrasear. */
  excerpt?: string;
  label: string;
}

export interface MedicalSafetyAlert {
  id: string;
  type: MedicalAlertType;
  severity: AlertSeverity;
  intervention: AlertIntervention;
  title: string;
  description: string;
  evidence: AlertEvidence[];
  recommendedAction: string;
  disclaimer: string;
  /** `true` si salió del motor local de reglas, sin intervención de IA. */
  deterministic: boolean;
  detectedAt: string;
  /** Decisión del usuario, registrada para la auditoría. */
  acknowledgement?: {
    state: "PENDING" | "ACKNOWLEDGED" | "DISMISSED" | "CONFIRMED_WITH_DOCTOR";
    at?: string;
    note?: string;
  };
}

export interface MedicalDuplicate {
  id: string;
  kind: "MEDICATION" | "DIAGNOSIS" | "LAB_RESULT" | "DOCUMENT";
  label: string;
  existingRecordId: string;
  incomingLabel: string;
  similarity: number;
}

export interface MedicalContradiction {
  id: string;
  kind: "DOSE" | "FREQUENCY" | "DIAGNOSIS" | "STATUS" | "DATE";
  description: string;
  previousValue: string;
  incomingValue: string;
  previousRecordId?: string;
}

export interface RelatedMedicalRecord {
  id: string;
  recordType: string;
  label: string;
  date?: string;
  relevance: string;
}

export interface MedicalHistoryComparisonInput {
  patientHistory: PatientMedicalContext;
  newRecord: MedicalRecordCandidate;
}

export interface MedicalHistoryComparisonResult {
  alerts: MedicalSafetyAlert[];
  duplicates: MedicalDuplicate[];
  contradictions: MedicalContradiction[];
  relatedRecords: RelatedMedicalRecord[];
  suggestedQuestions: string[];
  requiresProfessionalReview: boolean;
}

/** Orden de presentación: lo más grave primero, siempre. */
export const SEVERITY_ORDER: Record<AlertSeverity, number> = {
  CRITICAL: 0,
  HIGH: 1,
  MEDIUM: 2,
  LOW: 3,
};

export function sortAlerts(alerts: MedicalSafetyAlert[]): MedicalSafetyAlert[] {
  return [...alerts].sort(
    (a, b) =>
      SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] ||
      Date.parse(b.detectedAt) - Date.parse(a.detectedAt),
  );
}
