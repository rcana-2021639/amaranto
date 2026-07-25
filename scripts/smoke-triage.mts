/**
 * Comprobación del motor de triage.
 * Incluye el caso del brief (accidente de tránsito) y los bordes que más
 * daño harían si se equivocaran.
 *
 *   npx tsx scripts/smoke-triage.mts
 */
import { runTriage } from "../src/services/triage/index.js";
import type { EmergencyTriageInput } from "../src/types/emergency.js";

let failed = 0;
function check(label: string, condition: boolean, detail?: string) {
  if (!condition) failed++;
  console.log(`${condition ? "OK   " : "FALLA"} ${label}${detail ? ` — ${detail}` : ""}`);
}

const danielPatient = {
  age: 29,
  bloodType: "O+",
  allergies: ["Penicilina"],
  conditions: ["Diabetes mellitus tipo 1", "Epilepsia"],
  medications: ["Insulina de acción rápida", "Levetiracetam"],
  criticalNotes: [],
};

function triage(incident: Partial<EmergencyTriageInput["incident"]>) {
  return runTriage({
    patient: danielPatient,
    incident: {
      type: "Accidente",
      conscious: null,
      breathing: null,
      pulseDetected: null,
      bleeding: "unknown",
      seizure: false,
      canSpeak: null,
      canMove: null,
      ...incident,
    },
  });
}

console.log("\n--- Caso del brief: accidente de tránsito ---");
const crash = triage({
  type: "Accidente de tránsito",
  conscious: false,
  breathing: true,
  pulseDetected: true,
  bleeding: "moderate",
  canSpeak: false,
  canMove: false,
  possibleNeckOrBackInjury: true,
});
check("prioridad ROJA", crash.priority === "RED", crash.priority);
check("indica llamar a emergencias", crash.callEmergencyServices);
check(
  "prohíbe mover por posible lesión cervical",
  crash.prohibitedActions.some((a) => /no mueva/i.test(a)),
);
check(
  "prohíbe dar alimentos o líquidos por inconsciencia",
  crash.prohibitedActions.some((a) => /agua, alimentos/i.test(a)),
);
check(
  "informa de diabetes, epilepsia y alergia",
  crash.relatedConditions.includes("Diabetes") &&
    crash.relatedConditions.includes("Epilepsia") &&
    crash.identifiedRisks.some((r) => /penicilina/i.test(r)),
);
check("registra qué reglas se dispararon", crash.triggeredRules.length >= 4, crash.triggeredRules.join(", "));
console.log(`   → ${crash.title}`);

console.log("\n--- Parada respiratoria ---");
const noBreath = triage({ conscious: false, breathing: false, pulseDetected: false });
check("prioridad ROJA", noBreath.priority === "RED");
check(
  "manda iniciar RCP",
  noBreath.immediateActions.some((a) => /compresiones/i.test(a)),
);

console.log("\n--- Convulsión de 7 minutos ---");
const status = triage({ seizure: true, seizureDurationMinutes: 7, conscious: false });
check("prioridad ROJA", status.priority === "RED", status.priority);
check(
  "prohíbe meter objetos en la boca",
  status.prohibitedActions.some((a) => /boca/i.test(a)),
);
check(
  "prohíbe inmovilizar",
  status.prohibitedActions.some((a) => /sujete|inmovilice/i.test(a)),
);

console.log("\n--- Convulsión breve (2 minutos) ---");
const shortSeizure = triage({ seizure: true, seizureDurationMinutes: 2, conscious: true });
check(
  "NARANJA, no roja: la duración cambia la prioridad",
  shortSeizure.priority === "ORANGE",
  shortSeizure.priority,
);

console.log("\n--- Anafilaxia ---");
const ana = triage({
  conscious: true,
  breathing: true,
  possibleAllergicReaction: true,
  breathingDifficulty: true,
});
check("prioridad ROJA", ana.priority === "RED", ana.priority);
check(
  "prohíbe acostar boca arriba",
  ana.prohibitedActions.some((a) => /acueste/i.test(a)),
);

console.log("\n--- Caso leve: consciente, sin sangrado ---");
const mild = triage({
  type: "Caída leve",
  conscious: true,
  breathing: true,
  pulseDetected: true,
  bleeding: "none",
  canSpeak: true,
  canMove: true,
  painLevel: 3,
});
check(
  "no escala a rojo ni naranja por las alergias del perfil",
  mild.priority === "YELLOW",
  mild.priority,
);
check("no fuerza llamada a emergencias", mild.callEmergencyServices === false);
check(
  "aun así avisa de las alergias al personal sanitario",
  mild.immediateActions.some((a) => /penicilina/i.test(a)),
);

console.log("\n--- Información incompleta ---");
const vague = triage({ type: "Desconocido" });
check(
  "la confianza baja cuando no se respondió casi nada",
  vague.confidence <= 0.2,
  `confianza = ${vague.confidence}`,
);
check(
  "nunca afirma que la persona está bien",
  !/está bien|sin peligro|no hay riesgo/i.test(vague.summary),
);

console.log("\n--- Entorno peligroso ---");
const danger = triage({ conscious: true, breathing: true, environmentalRisks: ["tráfico", "fuego"] });
check(
  "prioriza la seguridad del rescatista",
  danger.immediateActions.some((a) => /su seguridad es la primera/i.test(a)),
);

console.log("\n--- Instrucciones habladas ---");
check(
  "el texto hablado es corto y numerado",
  crash.spokenInstructions.includes("1.") && crash.spokenInstructions.length < 1200,
  `${crash.spokenInstructions.length} caracteres`,
);
check("todo resultado lleva descargo", crash.disclaimer.length > 40);

if (failed > 0) {
  console.error(`\n${failed} comprobación(es) fallida(s).\n`);
  process.exit(1);
}
console.log("\nMotor de triage verificado.\n");
