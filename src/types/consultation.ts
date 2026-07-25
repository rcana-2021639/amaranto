import type { MedicalSafetyAlert } from "./alerts";

/**
 * Modo Consulta: el sistema escucha una consulta médica con autorización
 * explícita y contrasta lo que se dice con el historial.
 *
 * El consentimiento no es una casilla escondida: es un objeto de primera clase
 * con su propia marca de tiempo y su propia política de retención.
 */

export type Speaker = "DOCTOR" | "PATIENT" | "COMPANION" | "UNKNOWN";

export interface ConsultationTranscriptChunk {
  id: string;
  sessionId: string;
  speaker: Speaker;
  text: string;
  /** Milisegundos desde el inicio de la sesión. */
  timestamp: number;
  /** `true` mientras el reconocimiento de voz aún puede corregir el texto. */
  interim: boolean;
  editedByUser: boolean;
}

export interface ConsultationMentionedMedication {
  name: string;
  dose?: string;
  frequency?: string;
  duration?: string;
  route?: string;
  /** Índice del fragmento donde se mencionó, para poder mostrar la evidencia. */
  chunkId?: string;
}

export interface ConsultationAnalysis {
  symptoms: string[];
  diagnosesMentioned: string[];
  medicationsMentioned: ConsultationMentionedMedication[];
  testsRequested: string[];
  proceduresMentioned: string[];
  recommendations: string[];
  followUpPlan: string[];
  restrictions: string[];
  unresolvedQuestions: string[];
  alerts: MedicalSafetyAlert[];
  suggestedQuestions: string[];
  summary: string;
  /** Se recalcula de forma incremental conforme llegan fragmentos. */
  analyzedChunkCount: number;
  engine: "DETERMINISTIC" | "AI_ASSISTED";
}

export type ConsultationStatus = "IDLE" | "RECORDING" | "PAUSED" | "ANALYZING" | "FINISHED" | "DISCARDED";

/** Qué se conserva al terminar. Lo elige el paciente antes de empezar. */
export type RetentionPolicy = "SUMMARY_ONLY" | "TRANSCRIPT_AND_SUMMARY" | "AUDIO_TRANSCRIPT_AND_SUMMARY";

export interface ConsultationConsent {
  granted: boolean;
  grantedAt: string;
  retention: RetentionPolicy;
  /** Texto exacto que aceptó el usuario, guardado tal cual para la auditoría. */
  noticeShown: string;
}

export interface ConsultationSession {
  id: string;
  patientId: string;
  status: ConsultationStatus;
  consent: ConsultationConsent;
  startedAt: string;
  endedAt?: string;
  durationMs: number;
  reasonForVisit?: string;
  providerName?: string;
  clinicName?: string;
  chunks: ConsultationTranscriptChunk[];
  analysis?: ConsultationAnalysis;
  /** Fuente del audio: real o reproducción de la consulta de ejemplo. */
  inputMode: "MICROPHONE" | "SCRIPTED_PLAYBACK" | "MANUAL_TEXT";
}

export interface ConsultationSummary {
  id: string;
  sessionId: string;
  reasonForVisit: string;
  symptoms: string[];
  communicatedDiagnosis: string[];
  prescribedMedications: ConsultationMentionedMedication[];
  instructions: string[];
  testsRequested: string[];
  nextSteps: string[];
  detectedAlerts: MedicalSafetyAlert[];
  unresolvedQuestions: string[];
  dataRequiringConfirmation: string[];
  generatedAt: string;
  addedToTimeline: boolean;
}

export interface SuggestedQuestion {
  id: string;
  text: string;
  /** Por qué el sistema cree que esta pregunta importa. Se muestra al usuario. */
  rationale: string;
  priority: number;
  relatedAlertId?: string;
  asked: boolean;
}

/** Nunca se muestran más de cinco: pasado ese punto, nadie pregunta ninguna. */
export const MAX_SUGGESTED_QUESTIONS = 5;
