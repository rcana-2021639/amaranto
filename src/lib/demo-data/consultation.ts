import type { Speaker } from "@/types/consultation";

/**
 * Consulta de ejemplo reproducible.
 *
 * Existe por una razón concreta: el reconocimiento de voz del navegador falla
 * en salas ruidosas, en Firefox y en buena parte de los móviles. Cuando eso
 * pasa, el Modo Consulta no puede quedarse en blanco — reproduce este guion
 * fragmento a fragmento con sus tiempos reales, y el resto del sistema
 * (detección, comparación, alertas) funciona exactamente igual.
 */

export interface ScriptedTranscriptLine {
  speaker: Speaker;
  text: string;
  /** Milisegundos desde el inicio de la sesión. */
  at: number;
}

export const DEMO_CONSULTATION_SCRIPT: ScriptedTranscriptLine[] = [
  {
    speaker: "DOCTOR",
    text: "Buenos días Daniel, cuénteme qué lo trae hoy.",
    at: 0,
  },
  {
    speaker: "PATIENT",
    text: "Llevo cuatro días con dolor de garganta y fiebre. Ayer me subió a treinta y ocho y medio.",
    at: 3400,
  },
  {
    speaker: "DOCTOR",
    text: "Voy a revisarle la garganta. Sí, se ve bastante inflamada y hay placas.",
    at: 9200,
  },
  {
    speaker: "DOCTOR",
    text: "Es una faringitis bacteriana. Por la infección voy a recetarle amoxicilina de quinientos miligramos cada ocho horas durante siete días.",
    at: 14800,
  },
  {
    speaker: "PATIENT",
    text: "De acuerdo.",
    at: 22600,
  },
  {
    speaker: "DOCTOR",
    text: "También continúe tomando sus medicamentos habituales, no los suspenda.",
    at: 25100,
  },
  {
    speaker: "DOCTOR",
    text: "Si en tres días no mejora la fiebre, regrese a control.",
    at: 30400,
  },
  {
    speaker: "PATIENT",
    text: "Perfecto, muchas gracias doctora.",
    at: 35200,
  },
];

/** Duración total del guion, útil para el temporizador de la interfaz. */
export const DEMO_CONSULTATION_DURATION_MS =
  DEMO_CONSULTATION_SCRIPT[DEMO_CONSULTATION_SCRIPT.length - 1].at + 4000;

export const DEMO_CONSULTATION_CONTEXT = {
  reasonForVisit: "Dolor de garganta y fiebre de cuatro días de evolución",
  providerName: "Dra. Elena Ruiz",
  clinicName: "Clínica San Rafael",
} as const;

/**
 * Receta de ejemplo, escrita como saldría de un OCR sobre una foto movida:
 * con la palabra clave mal leída. Sirve para comprobar que la corrección de
 * erratas del catálogo sigue disparando la alerta de alergia.
 */
export const DEMO_PRESCRIPTION_OCR_TEXT = `CLINICA SAN RAFAEL
Dra. Elena Ruiz  -  Colegiado 8842
Paciente: Daniel Morales        Fecha: 12/07/2026

Dx: Faringitis bacteriana

Rp/
  1. AMOXICILlNA 500 mg  ------  caja x 21 caps
     Tomar 1 capsula cada 8 horas por 7 dias

  2. Paracetamol 500 mg
     1 tableta cada 8 horas si hay fiebre

Continuar tratamiento habitual.
Control en 3 dias si no hay mejoria.`;

export const DEMO_ALLERGY_REPORT_TEXT = `LABORATORIO CLINICO CENTRAL
INFORME DE PRUEBAS DE ALERGIA

Paciente: Daniel Morales
Fecha de toma: 14/03/2023

IgE especifica - Penicilina G:  18.4 kU/L   (Ref. < 0.35)  ALTO

CONCLUSION: Reaccion de hipersensibilidad GRAVE a penicilina.
Se recomienda evitar penicilinas y derivados. Considerar
reactividad cruzada con cefalosporinas.

Dr. Marco Villalobos - Inmunologia`;
