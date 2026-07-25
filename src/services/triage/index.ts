import type {
  EmergencyTriageInput,
  EmergencyTriageResult,
  TriagePriority,
} from "@/types/emergency";

/**
 * Motor determinístico de triage.
 *
 * Quien usa esto es un desconocido asustado sosteniendo el teléfono de otra
 * persona. Por eso:
 *
 *  - Solo entran observaciones que se pueden **ver** o **preguntar**. Ningún
 *    signo vital de dispositivo, porque no hay dispositivo.
 *  - Las reglas son locales y ordenadas por gravedad. No hay llamada de red
 *    en el camino crítico: en una emergencia la cobertura es lo primero que
 *    falla.
 *  - La salida incluye `triggeredRules`, así que cualquier decisión se puede
 *    auditar después: se ve exactamente qué disparó el rojo.
 *  - Las acciones prohibidas pesan tanto como las inmediatas. La mayoría del
 *    daño en primeros auxilios lo causa alguien con buena intención haciendo
 *    algo de más.
 */

const DISCLAIMER =
  "Orientación de primeros auxilios generada automáticamente. No sustituye a los servicios de emergencia ni a la evaluación de un profesional. Ante cualquier duda, llame al número de emergencias.";

interface RuleHit {
  id: string;
  priority: TriagePriority;
  risk: string;
  immediate?: string[];
  prohibited?: string[];
}

const PRIORITY_RANK: Record<TriagePriority, number> = { RED: 0, ORANGE: 1, YELLOW: 2, GREEN: 3 };

function highest(a: TriagePriority, b: TriagePriority): TriagePriority {
  return PRIORITY_RANK[a] <= PRIORITY_RANK[b] ? a : b;
}

export function runTriage(input: EmergencyTriageInput): EmergencyTriageResult {
  const { patient, incident } = input;
  const hits: RuleHit[] = [];

  /* ---------- Reglas de prioridad ROJA (riesgo vital inmediato) ---------- */

  if (incident.breathing === false) {
    hits.push({
      id: "no-breathing",
      priority: "RED",
      risk: "La persona no respira.",
      immediate: [
        "Llame de inmediato a los servicios de emergencia y active el altavoz.",
        "Si sabe hacer reanimación cardiopulmonar, inicie compresiones en el centro del pecho, fuertes y rápidas.",
        "Si hay otra persona, pídale que busque un desfibrilador.",
      ],
      prohibited: ["No deje a la persona sola para buscar ayuda si puede llamar desde ahí."],
    });
  }

  if (incident.pulseDetected === false) {
    hits.push({
      id: "no-pulse",
      priority: "RED",
      risk: "No se detecta pulso.",
      immediate: [
        "Llame de inmediato a los servicios de emergencia.",
        "Inicie compresiones torácicas si sabe hacerlo y continúe hasta que llegue ayuda.",
      ],
    });
  }

  if (incident.conscious === false && incident.breathing !== false) {
    hits.push({
      id: "unconscious",
      priority: "RED",
      risk: "La persona está inconsciente.",
      immediate: [
        "Llame a los servicios de emergencia.",
        "Compruebe que la vía aérea esté despejada y vigile la respiración sin interrupción.",
      ],
      prohibited: [
        "No le dé agua, alimentos ni medicamentos por la boca: podría atragantarse.",
      ],
    });
  }

  if (incident.bleeding === "severe") {
    hits.push({
      id: "severe-bleeding",
      priority: "RED",
      risk: "Sangrado severo.",
      immediate: [
        "Llame a los servicios de emergencia.",
        "Presione la herida con fuerza y de forma continua con un paño limpio.",
        "Si el paño se empapa, coloque otro encima sin retirar el primero.",
      ],
      prohibited: ["No retire objetos clavados en la herida."],
    });
  }

  if (incident.chestPain || (incident.painLevel !== undefined && incident.painLevel >= 7 && /pecho|torax|torácic/i.test(incident.painLocation ?? ""))) {
    hits.push({
      id: "chest-pain",
      priority: "RED",
      risk: "Dolor torácico intenso: puede indicar un problema cardíaco.",
      immediate: [
        "Llame a los servicios de emergencia.",
        "Mantenga a la persona sentada, en reposo absoluto y tranquila.",
        "Afloje la ropa que apriete el cuello o el pecho.",
      ],
      prohibited: [
        "No permita que camine ni haga esfuerzo.",
        "No le dé medicamentos por su cuenta.",
      ],
    });
  }

  if (incident.possibleAllergicReaction && incident.breathingDifficulty) {
    hits.push({
      id: "anaphylaxis",
      priority: "RED",
      risk: "Posible reacción alérgica grave con dificultad respiratoria (anafilaxia).",
      immediate: [
        "Llame a los servicios de emergencia y diga que puede ser una reacción alérgica grave.",
        "Si la persona lleva autoinyector de adrenalina y usted sabe usarlo, ayúdela a aplicarlo.",
        "Manténgala sentada e incorporada para que respire mejor.",
      ],
      prohibited: ["No la acueste boca arriba si le cuesta respirar."],
    });
  }

  if (incident.seizure && (incident.seizureDurationMinutes ?? 0) >= 5) {
    hits.push({
      id: "status-epilepticus",
      priority: "RED",
      risk: "Convulsión prolongada de cinco minutos o más.",
      immediate: [
        "Llame a los servicios de emergencia: una convulsión tan larga es una urgencia.",
        "Retire objetos duros del entorno y proteja la cabeza con algo blando.",
      ],
      prohibited: [
        "No introduzca nada en la boca.",
        "No sujete ni inmovilice a la persona.",
      ],
    });
  }

  /* ---------- Prioridad NARANJA (muy urgente) ---------- */

  if (incident.seizure && (incident.seizureDurationMinutes ?? 0) < 5) {
    hits.push({
      id: "seizure",
      priority: "ORANGE",
      risk: "Convulsión en curso.",
      immediate: [
        "Cronometre la convulsión: si supera los cinco minutos, llame a emergencias.",
        "Aparte objetos peligrosos y coloque algo blando bajo la cabeza.",
        "Cuando termine, gire a la persona de lado con cuidado si no sospecha lesión de cuello.",
      ],
      prohibited: [
        "No introduzca nada en la boca: es un mito peligroso.",
        "No sujete ni inmovilice sus movimientos.",
      ],
    });
  }

  if (incident.breathingDifficulty && incident.breathing !== false) {
    hits.push({
      id: "breathing-difficulty",
      priority: "ORANGE",
      risk: "Dificultad para respirar.",
      immediate: [
        "Ayude a la persona a sentarse e inclinarse ligeramente hacia adelante.",
        "Afloje la ropa ajustada y procure un ambiente ventilado.",
        "Si empeora o los labios se ponen azulados, llame a emergencias.",
      ],
    });
  }

  if (incident.bleeding === "moderate") {
    hits.push({
      id: "moderate-bleeding",
      priority: "ORANGE",
      risk: "Sangrado moderado.",
      immediate: [
        "Presione la herida con un paño limpio de forma continua.",
        "Si es posible, eleve la zona por encima del nivel del corazón.",
      ],
      prohibited: ["No aplique torniquete salvo que el sangrado sea masivo y no ceda."],
    });
  }

  if (incident.canSpeak === false && incident.conscious !== false) {
    hits.push({
      id: "cannot-speak",
      priority: "ORANGE",
      risk: "La persona está consciente pero no puede hablar.",
      immediate: [
        "Compruebe si se está atragantando: si no puede toser ni respirar, pida ayuda urgente.",
        "Hágale preguntas de sí o no para que responda con gestos.",
      ],
    });
  }

  /* ---------- Prioridad AMARILLA ---------- */

  if (incident.canMove === false && incident.conscious !== false) {
    hits.push({
      id: "cannot-move",
      priority: "YELLOW",
      risk: "La persona no puede moverse.",
      immediate: ["Manténgala quieta y abrigada mientras llega ayuda."],
      prohibited: ["No la obligue a levantarse ni a caminar."],
    });
  }

  if (incident.painLevel !== undefined && incident.painLevel >= 7) {
    hits.push({
      id: "severe-pain",
      priority: "YELLOW",
      risk: `Dolor intenso${incident.painLocation ? ` en ${incident.painLocation.toLowerCase()}` : ""}.`,
      immediate: ["Busque una posición que le resulte cómoda y evite moverla más de lo necesario."],
      prohibited: ["No le administre analgésicos sin indicación médica."],
    });
  }

  /* ---------- Reglas de acción, independientes de la prioridad ---------- */

  if (incident.possibleNeckOrBackInjury) {
    hits.push({
      id: "spinal-precaution",
      priority: "ORANGE",
      risk: "Posible lesión de cuello o espalda.",
      immediate: [
        "Mantenga la cabeza alineada con el cuerpo y sujétela con las manos sin tirar.",
      ],
      prohibited: [
        "No mueva a la persona salvo que exista un peligro inmediato en el lugar.",
        "No le doble ni gire el cuello.",
      ],
    });
  }

  if ((incident.environmentalRisks?.length ?? 0) > 0) {
    hits.push({
      id: "environment-risk",
      priority: "ORANGE",
      risk: `Riesgo en el entorno: ${incident.environmentalRisks!.join(", ")}.`,
      immediate: [
        "Antes de acercarse, asegure el lugar. Su seguridad es la primera prioridad.",
        "Si no puede hacerlo con seguridad, espere a los servicios de emergencia.",
      ],
    });
  }

  /* ---------- Contexto clínico propio del paciente ---------- */

  const relatedConditions: string[] = [];
  const conditionsLower = patient.conditions.map((c) => c.toLowerCase());

  if (conditionsLower.some((c) => c.includes("diabet"))) {
    relatedConditions.push("Diabetes");
    if (incident.conscious === false || incident.canSpeak === false) {
      hits.push({
        id: "diabetes-context",
        priority: "ORANGE",
        risk: "Tiene diabetes: una bajada de azúcar puede explicar la alteración de conciencia.",
        immediate: [
          "Informe a los servicios de emergencia de que la persona tiene diabetes y usa insulina.",
        ],
        prohibited: [
          "No le dé azúcar ni bebidas por la boca si está inconsciente o no traga bien.",
        ],
      });
    }
  }

  if (conditionsLower.some((c) => c.includes("epilep"))) {
    relatedConditions.push("Epilepsia");
    hits.push({
      id: "epilepsy-context",
      priority: "YELLOW",
      risk: "Tiene epilepsia diagnosticada.",
      immediate: ["Informe a los servicios de emergencia de su epilepsia y su tratamiento."],
    });
  }

  if (conditionsLower.some((c) => c.includes("cardi") || c.includes("hipertens"))) {
    relatedConditions.push("Antecedente cardiovascular");
  }

  if (conditionsLower.some((c) => c.includes("asma"))) {
    relatedConditions.push("Asma");
  }

  if (patient.allergies.length > 0) {
    hits.push({
      id: "allergy-context",
      priority: "YELLOW",
      risk: `Alergias registradas: ${patient.allergies.join(", ")}.`,
      immediate: [
        `Informe al personal sanitario de estas alergias: ${patient.allergies.join(", ")}.`,
      ],
      prohibited: ["No le administre ningún medicamento sin indicación profesional."],
    });
  }

  /* ---------- Resolución ---------- */

  let priority: TriagePriority = hits.length > 0 ? "GREEN" : "GREEN";
  for (const hit of hits) priority = highest(priority, hit.priority);

  // Sin ninguna observación de riesgo, no se afirma que esté bien: se pide
  // vigilancia. Un verde aquí significa "no vemos señales de alarma", no
  // "no hay peligro".
  const identifiedRisks = unique(hits.map((h) => h.risk));
  const immediateActions = unique(hits.flatMap((h) => h.immediate ?? []));
  const prohibitedActions = unique(hits.flatMap((h) => h.prohibited ?? []));

  const callEmergencyServices = priority === "RED" || priority === "ORANGE";

  if (callEmergencyServices && !immediateActions.some((a) => /llame/i.test(a))) {
    immediateActions.unshift("Llame a los servicios de emergencia.");
  }

  if (immediateActions.length === 0) {
    immediateActions.push(
      "Acompañe a la persona y vigile su respiración y su nivel de conciencia.",
      "Si aparece cualquier cambio, llame a los servicios de emergencia.",
    );
  }

  prohibitedActions.push("No le dé medicamentos que no le hayan sido indicados por un profesional.");

  const title = titleFor(priority);
  const summary = buildSummary(priority, identifiedRisks, incident);

  return {
    priority,
    title,
    summary,
    identifiedRisks,
    immediateActions,
    prohibitedActions: unique(prohibitedActions),
    relatedConditions,
    callEmergencyServices,
    spokenInstructions: buildSpokenInstructions(priority, immediateActions, prohibitedActions),
    // La confianza baja cuando faltan observaciones básicas: el sistema
    // reconoce que está decidiendo con información incompleta.
    confidence: computeConfidence(incident),
    disclaimer: DISCLAIMER,
    triggeredRules: hits.map((h) => h.id),
    engine: "DETERMINISTIC",
    generatedAt: new Date().toISOString(),
  };
}

function titleFor(priority: TriagePriority): string {
  switch (priority) {
    case "RED":
      return "Prioridad roja — atención inmediata";
    case "ORANGE":
      return "Prioridad naranja — muy urgente";
    case "YELLOW":
      return "Prioridad amarilla — requiere valoración";
    default:
      return "Prioridad verde — vigilar de cerca";
  }
}

function buildSummary(
  priority: TriagePriority,
  risks: string[],
  incident: EmergencyTriageInput["incident"],
): string {
  const head =
    priority === "RED"
      ? "Se identificaron signos que requieren atención médica inmediata."
      : priority === "ORANGE"
        ? "Se identificaron signos que requieren atención médica urgente."
        : priority === "YELLOW"
          ? "Se identificaron signos que requieren valoración médica."
          : "No se identificaron signos de alarma inmediatos con la información proporcionada.";

  const detail = risks.length > 0 ? ` ${risks.slice(0, 3).join(" ")}` : "";
  const context = incident.type ? ` Situación reportada: ${incident.type.toLowerCase()}.` : "";
  return `${head}${context}${detail}`;
}

/**
 * Texto para síntesis de voz. Frases cortas, una idea por frase, sin
 * tecnicismos: alguien lo va a escuchar mientras hace otra cosa con las manos.
 */
function buildSpokenInstructions(
  priority: TriagePriority,
  immediate: string[],
  prohibited: string[],
): string {
  const parts: string[] = [];
  if (priority === "RED") {
    parts.push("Atención. Esta situación requiere ayuda médica inmediata.");
  } else if (priority === "ORANGE") {
    parts.push("Esta situación es urgente.");
  }
  parts.push("Haga lo siguiente.");
  immediate.slice(0, 4).forEach((action, index) => parts.push(`${index + 1}. ${action}`));
  if (prohibited.length > 0) {
    parts.push("Importante. Evite lo siguiente.");
    prohibited.slice(0, 3).forEach((action) => parts.push(action));
  }
  parts.push("Mantenga la calma. La ayuda va en camino.");
  return parts.join(" ");
}

/** Cuántas observaciones básicas se respondieron realmente. */
function computeConfidence(incident: EmergencyTriageInput["incident"]): number {
  const core = [
    incident.conscious,
    incident.breathing,
    incident.pulseDetected,
    incident.canSpeak,
    incident.canMove,
  ];
  const answered = core.filter((value) => value !== null && value !== undefined).length;
  const bleedingKnown = incident.bleeding !== "unknown" ? 1 : 0;
  return Number(((answered + bleedingKnown) / (core.length + 1)).toFixed(2));
}

function unique(values: string[]): string[] {
  return [...new Set(values.filter((value) => value.trim().length > 0))];
}
