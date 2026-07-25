import type {
  Allergy,
  EmergencyContact,
  FamilyMedicalHistoryEntry,
  InsuranceInformation,
  LabResult,
  MedicalCondition,
  Medication,
  PatientMedicalContext,
  PatientProfile,
  RecordProvenance,
  Surgery,
} from "@/types/medical";

/**
 * Cuenta de demostración.
 *
 * Aclaración importante sobre el alcance del producto: Amaranto va a
 * producción con usuarios reales, así que estos datos **no** son el sistema.
 * Son una cuenta sembrada y etiquetada como tal, para que alguien pueda
 * recorrer el flujo completo sin subir su propia información médica antes de
 * confiar en la plataforma. Vive aislada: ningún registro real la referencia.
 *
 * El caso reproduce el escenario clínico del brief: una alergia grave a
 * penicilina documentada en 2023 y una receta nueva de amoxicilina.
 */

export const DEMO_PATIENT_ID = "demo-daniel-morales";
export const DEMO_EMERGENCY_ID = "dm-7Q2X4K9VBN3PZ";

function provenance(
  overrides: Partial<RecordProvenance> & Pick<RecordProvenance, "source">,
): RecordProvenance {
  return {
    verified: "PATIENT_CONFIRMED",
    createdAt: "2023-03-14T10:00:00.000Z",
    updatedAt: "2023-03-14T10:00:00.000Z",
    ...overrides,
  };
}

export const demoProfile: PatientProfile = {
  id: DEMO_PATIENT_ID,
  fullName: "Daniel Morales",
  birthDate: "1996-08-22",
  language: "es",
  nationality: "Guatemalteca",
  biologicalSex: "MALE",
  bloodType: "O+",
  criticalNotes: [
    "Usa insulina de acción rápida antes de las comidas.",
    "Puede presentar crisis epilépticas; lleva levetiracetam consigo.",
  ],
  createdAt: "2023-01-10T08:00:00.000Z",
  updatedAt: "2026-06-02T18:30:00.000Z",
};

export const demoAllergies: Allergy[] = [
  {
    id: "demo-allergy-penicillin",
    substance: "Penicilina",
    normalizedSubstance: "penicilina",
    reaction: "Urticaria generalizada y edema de labios con dificultad respiratoria",
    severity: "LIFE_THREATENING",
    diagnosedAt: "2023-03-14",
    notes:
      "Confirmada mediante prueba de alergias en el Laboratorio Clínico Central. Informe archivado.",
    provenance: provenance({
      source: "DOCUMENT_EXTRACTION",
      sourceId: "demo-doc-allergy-test-2023",
      sourceDate: "2023-03-14",
      verified: "PROFESSIONAL_VERIFIED",
      confidence: 0.98,
    }),
  },
];

export const demoConditions: MedicalCondition[] = [
  {
    id: "demo-condition-diabetes",
    name: "Diabetes mellitus tipo 1",
    normalizedName: "diabetes mellitus tipo 1",
    code: "E10",
    status: "ACTIVE",
    diagnosedAt: "2012-05-02",
    criticalForEmergency: true,
    notes: "Control con insulina. Episodios de hipoglucemia ocasionales.",
    provenance: provenance({
      source: "PROFESSIONAL_ENTRY",
      verified: "PROFESSIONAL_VERIFIED",
      createdAt: "2012-05-02T09:00:00.000Z",
      updatedAt: "2025-11-18T09:00:00.000Z",
    }),
  },
  {
    id: "demo-condition-epilepsy",
    name: "Epilepsia",
    normalizedName: "epilepsia",
    code: "G40",
    status: "ACTIVE",
    diagnosedAt: "2018-09-11",
    criticalForEmergency: true,
    notes: "Crisis tónico-clónicas controladas con levetiracetam. Última crisis: marzo 2025.",
    provenance: provenance({
      source: "PROFESSIONAL_ENTRY",
      verified: "PROFESSIONAL_VERIFIED",
      createdAt: "2018-09-11T09:00:00.000Z",
      updatedAt: "2025-03-22T09:00:00.000Z",
    }),
  },
];

export const demoMedications: Medication[] = [
  {
    id: "demo-med-insulin",
    name: "Insulina de acción rápida",
    normalizedName: "insulina de accion rapida",
    activeIngredient: "Insulina lispro",
    dose: "Según esquema, 4–8 UI",
    frequency: "Antes de cada comida principal",
    route: "SUBCUTANEOUS",
    status: "ACTIVE",
    startedAt: "2012-05-10",
    indication: "Diabetes mellitus tipo 1",
    provenance: provenance({
      source: "PROFESSIONAL_ENTRY",
      verified: "PROFESSIONAL_VERIFIED",
      createdAt: "2012-05-10T09:00:00.000Z",
      updatedAt: "2025-11-18T09:00:00.000Z",
    }),
  },
  {
    id: "demo-med-levetiracetam",
    name: "Levetiracetam",
    normalizedName: "levetiracetam",
    activeIngredient: "Levetiracetam",
    dose: "500 mg",
    frequency: "Cada 12 horas",
    route: "ORAL",
    status: "ACTIVE",
    startedAt: "2018-09-15",
    indication: "Epilepsia",
    provenance: provenance({
      source: "PROFESSIONAL_ENTRY",
      verified: "PROFESSIONAL_VERIFIED",
      createdAt: "2018-09-15T09:00:00.000Z",
      updatedAt: "2025-03-22T09:00:00.000Z",
    }),
  },
];

export const demoSurgeries: Surgery[] = [
  {
    id: "demo-surgery-appendectomy",
    name: "Apendicectomía",
    performedAt: "2019-07-04",
    hospital: "Hospital Central",
    notes: "Apendicitis aguda no complicada. Recuperación sin incidencias.",
    leavesImplant: false,
    provenance: provenance({
      source: "DOCUMENT_EXTRACTION",
      sourceId: "demo-doc-discharge-2019",
      sourceDate: "2019-07-08",
      verified: "PROFESSIONAL_VERIFIED",
      confidence: 0.94,
      createdAt: "2019-07-08T09:00:00.000Z",
      updatedAt: "2019-07-08T09:00:00.000Z",
    }),
  },
];

export const demoLabResults: LabResult[] = [
  {
    id: "demo-lab-ige-penicillin",
    testName: "IgE específica — Penicilina G",
    normalizedTestName: "ige especifica penicilina g",
    value: "18.4",
    numericValue: 18.4,
    unit: "kU/L",
    referenceRange: "< 0.35",
    status: "CRITICAL_HIGH",
    measuredAt: "2023-03-14",
    laboratory: "Laboratorio Clínico Central",
    provenance: provenance({
      source: "DOCUMENT_EXTRACTION",
      sourceId: "demo-doc-allergy-test-2023",
      sourceDate: "2023-03-14",
      verified: "PROFESSIONAL_VERIFIED",
      confidence: 0.97,
    }),
  },
  {
    id: "demo-lab-hba1c-2026",
    testName: "Hemoglobina glicosilada (HbA1c)",
    normalizedTestName: "hemoglobina glicosilada hba1c",
    value: "7.4",
    numericValue: 7.4,
    unit: "%",
    referenceRange: "< 7.0",
    status: "HIGH",
    measuredAt: "2026-05-20",
    laboratory: "Laboratorio Clínico Central",
    provenance: provenance({
      source: "DOCUMENT_EXTRACTION",
      sourceId: "demo-doc-lab-2026",
      sourceDate: "2026-05-20",
      verified: "PATIENT_CONFIRMED",
      confidence: 0.93,
      createdAt: "2026-05-22T09:00:00.000Z",
      updatedAt: "2026-05-22T09:00:00.000Z",
    }),
  },
  {
    id: "demo-lab-hba1c-2025",
    testName: "Hemoglobina glicosilada (HbA1c)",
    normalizedTestName: "hemoglobina glicosilada hba1c",
    value: "6.8",
    numericValue: 6.8,
    unit: "%",
    referenceRange: "< 7.0",
    status: "NORMAL",
    measuredAt: "2025-11-18",
    laboratory: "Laboratorio Clínico Central",
    provenance: provenance({
      source: "DOCUMENT_EXTRACTION",
      sourceId: "demo-doc-lab-2025",
      sourceDate: "2025-11-18",
      verified: "PATIENT_CONFIRMED",
      confidence: 0.95,
      createdAt: "2025-11-20T09:00:00.000Z",
      updatedAt: "2025-11-20T09:00:00.000Z",
    }),
  },
];

export const demoFamilyHistory: FamilyMedicalHistoryEntry[] = [
  {
    id: "demo-family-1",
    relation: "Madre",
    condition: "Hipertensión arterial",
    ageAtDiagnosis: 48,
    provenance: provenance({ source: "PATIENT_MANUAL", verified: "PATIENT_CONFIRMED" }),
  },
  {
    id: "demo-family-2",
    relation: "Abuelo materno",
    condition: "Diabetes mellitus tipo 2",
    ageAtDiagnosis: 55,
    provenance: provenance({ source: "PATIENT_MANUAL", verified: "PATIENT_CONFIRMED" }),
  },
];

export const demoContacts: EmergencyContact[] = [
  {
    id: "demo-contact-ana",
    name: "Ana Morales",
    relation: "Hermana",
    phone: "+502 5555 0142",
    email: "ana.morales@example.com",
    priority: 1,
    language: "es",
    canReceiveLocation: true,
    canReceiveAlerts: true,
    canViewBasicInfo: true,
    canCollaborateOnHistory: true,
  },
  {
    id: "demo-contact-luis",
    name: "Luis Morales",
    relation: "Padre",
    phone: "+502 5555 0198",
    priority: 2,
    language: "es",
    canReceiveLocation: true,
    canReceiveAlerts: true,
    canViewBasicInfo: true,
    canCollaborateOnHistory: false,
  },
];

export const demoInsurance: InsuranceInformation = {
  provider: "VidaPlus",
  policyNumber: "VP-2019-884301",
  preferredHospital: "Hospital Central",
  primaryPhysician: "Dra. Elena Ruiz",
  usualClinic: "Clínica San Rafael",
};

/** Edad calculada a la fecha indicada, para que la demo no envejezca sola. */
export function calculateAge(birthDate: string, at: Date = new Date()): number {
  const born = new Date(birthDate);
  let age = at.getFullYear() - born.getFullYear();
  const monthDiff = at.getMonth() - born.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && at.getDate() < born.getDate())) age--;
  return age;
}

export function buildDemoPatientContext(at: Date = new Date()): PatientMedicalContext {
  return {
    profile: demoProfile,
    age: calculateAge(demoProfile.birthDate, at),
    allergies: demoAllergies,
    medications: demoMedications,
    conditions: demoConditions,
    surgeries: demoSurgeries,
    labResults: demoLabResults,
    familyHistory: demoFamilyHistory,
    contacts: demoContacts,
    insurance: demoInsurance,
  };
}
