/**
 * Emergencias.
 *
 * Todo lo de este archivo se consume sin sesión iniciada, por alguien que
 * probablemente esté nervioso y sostenga un teléfono ajeno. Dos consecuencias
 * de diseño: el formulario solo pregunta cosas que se pueden **ver**
 * (nunca signos vitales de un dispositivo que no tenemos), y el triage se
 * resuelve con reglas locales antes de que intervenga ninguna IA.
 */

export type TriagePriority = "RED" | "ORANGE" | "YELLOW" | "GREEN";

export type BleedingLevel = "none" | "minor" | "moderate" | "severe" | "unknown";

export interface EmergencyPatientSnapshot {
  age: number;
  bloodType?: string;
  allergies: string[];
  conditions: string[];
  medications: string[];
  criticalNotes: string[];
}

export interface EmergencyIncidentAssessment {
  type: string;
  description?: string;
  conscious: boolean | null;
  breathing: boolean | null;
  pulseDetected: boolean | null;
  bleeding: BleedingLevel;
  seizure: boolean;
  /** Minutos que lleva convulsionando, si aplica. Cambia la prioridad. */
  seizureDurationMinutes?: number;
  canSpeak: boolean | null;
  canMove: boolean | null;
  painLevel?: number;
  painLocation?: string;
  chestPain?: boolean;
  breathingDifficulty?: boolean;
  possibleAllergicReaction?: boolean;
  possibleNeckOrBackInjury?: boolean;
  environmentalRisks?: string[];
  estimatedMinutesSinceIncident?: number;
  additionalObservations?: string;
}

export interface EmergencyTriageInput {
  patient: EmergencyPatientSnapshot;
  incident: EmergencyIncidentAssessment;
}

export interface EmergencyTriageResult {
  priority: TriagePriority;
  title: string;
  summary: string;
  identifiedRisks: string[];
  immediateActions: string[];
  prohibitedActions: string[];
  relatedConditions: string[];
  callEmergencyServices: boolean;
  /** Texto pensado para ser leído en voz alta: frases cortas, sin tecnicismos. */
  spokenInstructions: string;
  confidence: number;
  disclaimer: string;
  /** Reglas que se dispararon. Se muestran para que la decisión sea auditable. */
  triggeredRules: string[];
  engine: "DETERMINISTIC" | "AI_ASSISTED";
  generatedAt: string;
}

export type EmergencyTimelineEventType =
  | "QR_SCANNED"
  | "LOCATION_SHARED"
  | "ASSESSMENT_STARTED"
  | "ASSESSMENT_COMPLETED"
  | "TRIAGE_GENERATED"
  | "VOICE_GUIDANCE_STARTED"
  | "CONTACT_ALERTED"
  | "EMERGENCY_SERVICES_REQUESTED"
  | "MEDICAL_PANEL_OPENED"
  | "PATIENT_RECEIVED";

export interface EmergencyTimelineEvent {
  id: string;
  emergencySessionId: string;
  type: EmergencyTimelineEventType;
  title: string;
  description?: string;
  timestamp: string;
  metadata?: Record<string, unknown>;
}

export type ContactAlertChannel = "SMS" | "EMAIL" | "PUSH" | "CALL" | "LOCATION";

export type ContactAlertState = "PREPARING" | "SENDING" | "DELIVERED" | "CONFIRMED" | "FAILED";

export interface ContactAlert {
  id: string;
  contactId: string;
  contactName: string;
  channel: ContactAlertChannel;
  state: ContactAlertState;
  updatedAt: string;
  /** Si el canal aún no está contratado, la interfaz lo dice sin disimular. */
  simulated: boolean;
  failureReason?: string;
}

/**
 * Información mínima que se expone públicamente al escanear el QR.
 * Cualquier campo que no aparezca aquí no sale del servidor: la lista es
 * la frontera de privacidad, no un filtro de presentación.
 */
export interface EmergencyPublicProfile {
  emergencyId: string;
  displayName: string;
  photoUrl?: string;
  age: number;
  bloodType: string;
  criticalAllergies: Array<{ substance: string; severity: string; reaction?: string }>;
  criticalConditions: string[];
  relevantMedications: Array<{ name: string; dose?: string }>;
  importantRestrictions: string[];
  primaryContact?: { name: string; relation: string; phone: string };
  preferredHospital?: string;
  insurance?: string;
  language: string;
  /** Momento de la última revisión del perfil por parte del paciente. */
  lastReviewedAt: string;
}

export interface EmergencySession {
  id: string;
  emergencyId: string;
  startedAt: string;
  endedAt?: string;
  assessment?: EmergencyIncidentAssessment;
  triage?: EmergencyTriageResult;
  timeline: EmergencyTimelineEvent[];
  contactAlerts: ContactAlert[];
  /** Datos del acceso, registrados siempre. */
  accessContext: {
    ipHash: string;
    userAgentHash: string;
    approximateLocation?: string;
    at: string;
  };
}

export const TRIAGE_LABELS: Record<TriagePriority, { label: string; meaning: string }> = {
  RED: { label: "Rojo", meaning: "Atención inmediata. Riesgo vital." },
  ORANGE: { label: "Naranja", meaning: "Muy urgente. Requiere evaluación rápida." },
  YELLOW: { label: "Amarillo", meaning: "Urgente. Necesita valoración médica." },
  GREEN: { label: "Verde", meaning: "Menos urgente. Vigilar y consultar." },
};
