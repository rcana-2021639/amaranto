/**
 * Núcleo del dominio clínico de Amaranto.
 *
 * Dos decisiones atraviesan todo este archivo:
 *
 * 1. Nada extraído automáticamente es un hecho. Todo dato que no haya sido
 *    confirmado por una persona viaja con `confidence` y `verified`, y la
 *    interfaz está obligada a mostrar esa diferencia.
 * 2. Toda afirmación clínica conserva su origen (`source`, `sourceId`). Si el
 *    sistema señala una contradicción, tiene que poder enseñar el papel.
 */

/* ==========================================================================
   Escalas transversales
   ========================================================================== */

export const CONFIDENCE_THRESHOLDS = {
  /** Por debajo de esto no se muestra como dato, sino como "ilegible". */
  unreadable: 0.35,
  /** Por debajo de esto la revisión humana es obligatoria. */
  requiresReview: 0.75,
  /** A partir de aquí se puede preseleccionar en el formulario de revisión. */
  confident: 0.9,
} as const;

export type ConfidenceLevel = "unreadable" | "uncertain" | "probable" | "confident";

export function confidenceLevel(value: number): ConfidenceLevel {
  if (value < CONFIDENCE_THRESHOLDS.unreadable) return "unreadable";
  if (value < CONFIDENCE_THRESHOLDS.requiresReview) return "uncertain";
  if (value < CONFIDENCE_THRESHOLDS.confident) return "probable";
  return "confident";
}

/** De dónde salió un dato. Nunca se pierde. */
export type RecordSource =
  | "DOCUMENT_EXTRACTION"
  | "CONSULTATION_TRANSCRIPT"
  | "PATIENT_MANUAL"
  | "PROFESSIONAL_ENTRY"
  | "EMERGENCY_RESPONDER"
  | "SEED_DEMO";

export type VerificationState = "UNVERIFIED" | "PATIENT_CONFIRMED" | "PROFESSIONAL_VERIFIED";

/** Campos de procedencia que acompañan a todo registro clínico. */
export interface RecordProvenance {
  source: RecordSource;
  sourceId?: string;
  sourceDate?: string;
  verified: VerificationState;
  confidence?: number;
  createdBy?: string;
  reviewedBy?: string;
  createdAt: string;
  updatedAt: string;
}

/* ==========================================================================
   Perfil del paciente
   ========================================================================== */

export type BloodType = "A+" | "A-" | "B+" | "B-" | "AB+" | "AB-" | "O+" | "O-" | "UNKNOWN";

export type AllergySeverity = "MILD" | "MODERATE" | "SEVERE" | "LIFE_THREATENING";

export interface Allergy {
  id: string;
  /** Sustancia tal como la nombró la fuente. */
  substance: string;
  /** Forma normalizada en minúsculas y sin acentos: es la que usa el motor de reglas. */
  normalizedSubstance: string;
  reaction?: string;
  severity: AllergySeverity;
  diagnosedAt?: string;
  notes?: string;
  provenance: RecordProvenance;
}

export type MedicationStatus = "ACTIVE" | "SUSPENDED" | "COMPLETED" | "AS_NEEDED";

export type MedicationRoute =
  | "ORAL"
  | "INTRAVENOUS"
  | "INTRAMUSCULAR"
  | "SUBCUTANEOUS"
  | "TOPICAL"
  | "INHALED"
  | "OPHTHALMIC"
  | "RECTAL"
  | "OTHER";

export interface Medication {
  id: string;
  name: string;
  normalizedName: string;
  /** Principio activo, cuando se pudo identificar. */
  activeIngredient?: string;
  dose?: string;
  frequency?: string;
  duration?: string;
  route?: MedicationRoute;
  status: MedicationStatus;
  startedAt?: string;
  stoppedAt?: string;
  prescribedBy?: string;
  indication?: string;
  provenance: RecordProvenance;
}

export type ConditionStatus = "ACTIVE" | "RESOLVED" | "IN_REMISSION" | "SUSPECTED";

export interface MedicalCondition {
  id: string;
  name: string;
  normalizedName: string;
  /** CIE-10 si la fuente lo trae. Nunca se infiere. */
  code?: string;
  status: ConditionStatus;
  diagnosedAt?: string;
  /** Marca las condiciones que deben viajar a la vista de emergencia. */
  criticalForEmergency: boolean;
  notes?: string;
  provenance: RecordProvenance;
}

export interface Surgery {
  id: string;
  name: string;
  performedAt?: string;
  hospital?: string;
  surgeon?: string;
  notes?: string;
  /** Implantes, marcapasos o material que un equipo de urgencias debe conocer. */
  leavesImplant: boolean;
  implantDetails?: string;
  provenance: RecordProvenance;
}

export type LabResultStatus = "LOW" | "NORMAL" | "HIGH" | "CRITICAL_LOW" | "CRITICAL_HIGH" | "UNKNOWN";

export interface LabResult {
  id: string;
  testName: string;
  normalizedTestName: string;
  value?: string;
  numericValue?: number;
  unit?: string;
  referenceRange?: string;
  status: LabResultStatus;
  measuredAt?: string;
  laboratory?: string;
  provenance: RecordProvenance;
}

export interface FamilyMedicalHistoryEntry {
  id: string;
  relation: string;
  condition: string;
  ageAtDiagnosis?: number;
  notes?: string;
  provenance: RecordProvenance;
}

export interface EmergencyContact {
  id: string;
  name: string;
  relation: string;
  phone: string;
  email?: string;
  /** 1 es el contacto principal. */
  priority: number;
  language: string;
  canReceiveLocation: boolean;
  canReceiveAlerts: boolean;
  canViewBasicInfo: boolean;
  canCollaborateOnHistory: boolean;
}

export interface InsuranceInformation {
  provider?: string;
  policyNumber?: string;
  preferredHospital?: string;
  primaryPhysician?: string;
  usualClinic?: string;
}

export interface PatientProfile {
  id: string;
  fullName: string;
  birthDate: string;
  photoUrl?: string;
  language: string;
  nationality?: string;
  /** Opcional y explicado en la interfaz: solo importa por su efecto clínico. */
  biologicalSex?: "FEMALE" | "MALE" | "INTERSEX" | "NOT_STATED";
  bloodType: BloodType;
  isPregnant?: boolean;
  criticalNotes: string[];
  createdAt: string;
  updatedAt: string;
}

/**
 * Fotografía completa del paciente que consumen los motores de reglas.
 * Es la entrada de toda comparación: nunca se compara contra la base de datos
 * directamente, siempre contra este objeto.
 */
export interface PatientMedicalContext {
  profile: PatientProfile;
  age: number;
  allergies: Allergy[];
  medications: Medication[];
  conditions: MedicalCondition[];
  surgeries: Surgery[];
  labResults: LabResult[];
  familyHistory: FamilyMedicalHistoryEntry[];
  contacts: EmergencyContact[];
  insurance: InsuranceInformation;
}

/* ==========================================================================
   Documentos médicos
   ========================================================================== */

export type MedicalDocumentType =
  | "PRESCRIPTION"
  | "LAB_RESULT"
  | "DIAGNOSIS"
  | "MEDICAL_REPORT"
  | "IMAGING_REPORT"
  | "VACCINATION"
  | "DISCHARGE_SUMMARY"
  | "MEDICAL_ORDER"
  | "CERTIFICATE"
  | "HANDWRITTEN_NOTE"
  | "UNKNOWN";

export type DocumentProcessingStatus =
  | "PENDING"
  | "UPLOADING"
  | "EXTRACTING_TEXT"
  | "ANALYZING"
  | "AWAITING_REVIEW"
  | "CONFIRMED"
  | "FAILED";

export interface MedicalDocumentInput {
  fileUrl?: string;
  fileName: string;
  mimeType: string;
  /** Texto ya extraído (PDF con capa de texto, o dictado del paciente). */
  extractedText?: string;
  /** Imagen en base64 para el análisis multimodal. */
  imageBase64?: string;
  patientContext?: PatientMedicalContext;
}

export interface ExtractedMedication {
  name: string;
  dose?: string;
  frequency?: string;
  duration?: string;
  route?: string;
  confidence: number;
}

export interface ExtractedDiagnosis {
  name: string;
  code?: string;
  confidence: number;
}

export interface ExtractedAllergy {
  substance: string;
  reaction?: string;
  severity?: string;
  confidence: number;
}

export interface ExtractedLabResult {
  testName: string;
  value?: string;
  unit?: string;
  referenceRange?: string;
  status?: "LOW" | "NORMAL" | "HIGH" | "UNKNOWN";
  confidence: number;
}

export interface MedicalDocumentAnalysis {
  documentType: MedicalDocumentType;
  title: string;
  documentDate?: string;
  providerName?: string;
  clinicName?: string;
  patientName?: string;
  medications: ExtractedMedication[];
  diagnoses: ExtractedDiagnosis[];
  allergies: ExtractedAllergy[];
  labResults: ExtractedLabResult[];
  procedures: string[];
  recommendations: string[];
  followUpInstructions: string[];
  rawText: string;
  summary: string;
  confidence: number;
  requiresHumanReview: boolean;
  detectedWarnings: string[];
  /** Qué motor produjo este análisis. Aparece en la interfaz sin adornos. */
  engine: "DETERMINISTIC" | "AI_ASSISTED";
}

export interface MedicalDocument {
  id: string;
  patientId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  /** Clave del blob cifrado. Nunca una URL pública. */
  storageKey?: string;
  documentType: MedicalDocumentType;
  status: DocumentProcessingStatus;
  uploadedAt: string;
  analysis?: MedicalDocumentAnalysis;
}

/* ==========================================================================
   Línea de tiempo médica
   ========================================================================== */

export type TimelineEventType =
  | "CONSULTATION"
  | "DIAGNOSIS"
  | "PRESCRIPTION"
  | "MEDICATION_STARTED"
  | "MEDICATION_STOPPED"
  | "ALLERGY"
  | "LAB_RESULT"
  | "SURGERY"
  | "HOSPITALIZATION"
  | "VACCINATION"
  | "DOCUMENT"
  | "ALERT"
  | "PERSONAL_NOTE"
  | "MEDICAL_OBSERVATION";

export interface MedicalTimelineEvent {
  id: string;
  patientId: string;
  eventType: TimelineEventType;
  title: string;
  summary: string;
  eventDate: string;
  providerName?: string;
  clinicName?: string;
  /** Identificadores de otros eventos relacionados (una receta y su alerta). */
  relatedEventIds: string[];
  /** Datos estructurados propios del tipo de evento. */
  metadata?: Record<string, unknown>;
  provenance: RecordProvenance;
}

/** Candidato a incorporarse al historial, aún sin confirmar. */
export interface MedicalRecordCandidate {
  medications: ExtractedMedication[];
  diagnoses: ExtractedDiagnosis[];
  allergies: ExtractedAllergy[];
  labResults: ExtractedLabResult[];
  procedures: string[];
  recordedAt: string;
  origin: "DOCUMENT" | "CONSULTATION" | "MANUAL";
  originId?: string;
}
