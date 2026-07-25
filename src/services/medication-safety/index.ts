import {
  CONDITION_CONTRAINDICATIONS,
  DRUG_INTERACTIONS,
  findDrugFamilies,
  getFamilyById,
  normalizeConditionName,
  normalizeDrugName,
  type DrugMatch,
  type InteractionSeverity,
} from "@/lib/medical/drug-catalog";
import type {
  AlertEvidence,
  AlertIntervention,
  AlertSeverity,
  MedicalAlertType,
  MedicalSafetyAlert,
} from "@/types/alerts";
import type { ExtractedMedication, PatientMedicalContext } from "@/types/medical";

/**
 * Motor determinístico de seguridad medicamentosa.
 *
 * Este archivo es la razón por la que Amaranto sigue protegiendo al paciente
 * aunque no haya red, aunque falle el proveedor de IA y aunque se acabe el
 * crédito de la API. Son reglas locales, puras y auditables: misma entrada,
 * misma salida, siempre. La IA que se añade después solo puede **enriquecer**
 * el texto de estas alertas; nunca eliminarlas ni rebajar su gravedad.
 *
 * Ninguna función de aquí concluye nada. Todas señalan y piden confirmación.
 */

const DISCLAIMER =
  "Esta observación es informativa, se generó automáticamente y debe ser validada por un profesional de la salud.";

let alertCounter = 0;
/** Identificador estable dentro de una misma evaluación. */
function alertId(type: string, key: string): string {
  alertCounter += 1;
  return `alert_${type.toLowerCase()}_${key.replace(/[^a-z0-9]+/gi, "-").slice(0, 40)}_${alertCounter}`;
}

function severityToIntervention(severity: AlertSeverity): AlertIntervention {
  if (severity === "CRITICAL") return "CRITICAL";
  if (severity === "HIGH") return "WARNING";
  return "INFORMATION";
}

function buildAlert(params: {
  type: MedicalAlertType;
  severity: AlertSeverity;
  key: string;
  title: string;
  description: string;
  evidence: AlertEvidence[];
  recommendedAction: string;
  intervention?: AlertIntervention;
}): MedicalSafetyAlert {
  return {
    id: alertId(params.type, params.key),
    type: params.type,
    severity: params.severity,
    intervention: params.intervention ?? severityToIntervention(params.severity),
    title: params.title,
    description: params.description,
    evidence: params.evidence,
    recommendedAction: params.recommendedAction,
    disclaimer: DISCLAIMER,
    deterministic: true,
    detectedAt: new Date().toISOString(),
    acknowledgement: { state: "PENDING" },
  };
}

function mapInteractionSeverity(severity: InteractionSeverity): AlertSeverity {
  return severity;
}

/* ==========================================================================
   Regla 1 — Conflicto con alergia registrada
   ========================================================================== */

/**
 * La regla más importante del sistema. Cubre tres caminos:
 *  a) el medicamento **es** la sustancia a la que el paciente es alérgico;
 *  b) el medicamento pertenece a la **misma familia** que esa sustancia
 *     (amoxicilina ↔ penicilina: el caso que motivó todo el producto);
 *  c) el medicamento pertenece a una familia con **reactividad cruzada**
 *     documentada (cefalosporinas ↔ penicilinas), que se señala con menos
 *     gravedad porque el riesgo real es menor, pero se señala.
 */
export function checkAllergyConflicts(
  medication: ExtractedMedication,
  context: PatientMedicalContext,
): MedicalSafetyAlert[] {
  const alerts: MedicalSafetyAlert[] = [];
  const medName = normalizeDrugName(medication.name);
  if (!medName) return alerts;

  const medMatches = findDrugFamilies(medication.name);
  const medFamilyIds = new Set(medMatches.map((m) => m.family.id));

  for (const allergy of context.allergies) {
    const allergen = allergy.normalizedSubstance || normalizeDrugName(allergy.substance);
    const allergyEvidence: AlertEvidence = {
      sourceType: "ALLERGY_RECORD",
      sourceId: allergy.id,
      sourceDate: allergy.diagnosedAt,
      excerpt: allergy.reaction
        ? `${allergy.substance} — ${allergy.reaction}`
        : allergy.substance,
      label: `Alergia registrada: ${allergy.substance}`,
    };

    // (a) Coincidencia directa con la sustancia.
    if (medName === allergen || medName.includes(allergen) || allergen.includes(medName)) {
      alerts.push(
        buildAlert({
          type: "ALLERGY_CONFLICT",
          severity: "CRITICAL",
          key: `${medName}-${allergen}-direct`,
          title: "Conflicto directo con una alergia registrada",
          description: `Se detectó ${medication.name}, y el historial contiene una alergia registrada a ${allergy.substance}${
            allergy.diagnosedAt ? ` desde ${formatYear(allergy.diagnosedAt)}` : ""
          }${allergy.reaction ? `, con esta reacción: ${allergy.reaction.toLowerCase()}` : ""}.`,
          evidence: [allergyEvidence],
          recommendedAction:
            "Confirme esta información con el médico antes de iniciar el tratamiento.",
        }),
      );
      continue;
    }

    const allergenMatches = findDrugFamilies(allergy.substance);

    // (b) Misma familia farmacológica.
    for (const allergenMatch of allergenMatches) {
      if (!medFamilyIds.has(allergenMatch.family.id)) continue;
      const family = allergenMatch.family;
      alerts.push(
        buildAlert({
          type: "ALLERGY_CONFLICT",
          severity: "CRITICAL",
          key: `${medName}-${allergen}-${family.id}`,
          title: "Posible conflicto crítico con una alergia registrada",
          description: `${capitalize(medication.name)} pertenece a la familia de ${family.label.toLowerCase()}, la misma que ${allergy.substance}, sustancia con alergia ${severityWord(
            allergy.severity,
          )} registrada${allergy.diagnosedAt ? ` en ${formatYear(allergy.diagnosedAt)}` : ""}.`,
          evidence: [
            allergyEvidence,
            {
              sourceType: "DRUG_CATALOG",
              sourceId: family.id,
              label: `Familia farmacológica: ${family.label}`,
              excerpt: `${capitalize(medication.name)} y ${allergy.substance} comparten familia.`,
            },
          ],
          recommendedAction:
            "Confirme esta información con el médico antes de iniciar el tratamiento.",
        }),
      );
    }

    // (c) Reactividad cruzada entre familias distintas.
    for (const allergenMatch of allergenMatches) {
      for (const cross of allergenMatch.family.crossReactiveWith ?? []) {
        if (!medFamilyIds.has(cross.familyId)) continue;
        const crossFamily = getFamilyById(cross.familyId);
        if (!crossFamily) continue;
        alerts.push(
          buildAlert({
            type: "ALLERGY_CONFLICT",
            severity: mapInteractionSeverity(cross.severity),
            key: `${medName}-${allergen}-cross-${cross.familyId}`,
            title: "Posible reactividad cruzada con una alergia registrada",
            description: `${capitalize(medication.name)} pertenece a ${crossFamily.label.toLowerCase()}. ${cross.note} El historial registra alergia a ${allergy.substance}.`,
            evidence: [
              allergyEvidence,
              {
                sourceType: "DRUG_CATALOG",
                sourceId: `${allergenMatch.family.id}->${cross.familyId}`,
                label: `Reactividad cruzada: ${allergenMatch.family.label} → ${crossFamily.label}`,
                excerpt: cross.note,
              },
            ],
            recommendedAction:
              "Mencione su alergia al médico y pregunte si este medicamento es seguro en su caso.",
          }),
        );
      }
    }
  }

  return alerts;
}

/* ==========================================================================
   Regla 2 — Duplicados, dosis y frecuencia
   ========================================================================== */

export function checkDuplicatesAndMismatches(
  medication: ExtractedMedication,
  context: PatientMedicalContext,
): MedicalSafetyAlert[] {
  const alerts: MedicalSafetyAlert[] = [];
  const incoming = normalizeDrugName(medication.name);
  if (!incoming) return alerts;

  for (const existing of context.medications) {
    const current = existing.normalizedName || normalizeDrugName(existing.name);
    const sameDrug = current === incoming;

    // Nombres distintos pero misma familia y mismo principio activo aparente.
    const similarName =
      !sameDrug &&
      (current.includes(incoming) || incoming.includes(current)) &&
      Math.min(current.length, incoming.length) >= 5;

    if (!sameDrug && !similarName) continue;

    const evidence: AlertEvidence = {
      sourceType: "MEDICATION_RECORD",
      sourceId: existing.id,
      sourceDate: existing.startedAt,
      excerpt: [existing.name, existing.dose, existing.frequency].filter(Boolean).join(" · "),
      label: `Medicamento en el historial: ${existing.name}`,
    };

    if (existing.status === "SUSPENDED") {
      alerts.push(
        buildAlert({
          type: "SUSPENDED_MEDICATION_REPRESCRIBED",
          severity: "HIGH",
          key: `${incoming}-suspended`,
          title: "Se receta un medicamento marcado como suspendido",
          description: `${capitalize(medication.name)} aparece en su historial como suspendido${
            existing.stoppedAt ? ` desde ${formatDate(existing.stoppedAt)}` : ""
          }.`,
          evidence: [evidence],
          recommendedAction:
            "Pregunte al médico si debe retomar este medicamento y por qué se había suspendido.",
        }),
      );
      continue;
    }

    if (existing.status !== "ACTIVE" && existing.status !== "AS_NEEDED") continue;

    if (sameDrug) {
      alerts.push(
        buildAlert({
          type: "DUPLICATE_MEDICATION",
          severity: "HIGH",
          key: `${incoming}-duplicate`,
          title: "Este medicamento ya aparece activo en su historial",
          description: `${capitalize(medication.name)} ya figura como tratamiento activo${
            existing.dose ? ` (${existing.dose}${existing.frequency ? `, ${existing.frequency.toLowerCase()}` : ""})` : ""
          }.`,
          evidence: [evidence],
          recommendedAction:
            "Pregunte si esta receta reemplaza al tratamiento anterior o se suma a él.",
        }),
      );
    } else {
      alerts.push(
        buildAlert({
          type: "DUPLICATE_MEDICATION",
          severity: "MEDIUM",
          key: `${incoming}-similar`,
          title: "Nombre muy parecido a un medicamento activo",
          description: `${capitalize(medication.name)} se parece a ${existing.name}, que ya toma. Podría tratarse del mismo tratamiento con otro nombre, o de dos medicamentos distintos.`,
          evidence: [evidence],
          recommendedAction: "Confirme con el médico si son el mismo medicamento.",
        }),
      );
    }

    // Dosis distinta para el mismo fármaco.
    if (sameDrug && medication.dose && existing.dose) {
      const incomingDose = normalizeDose(medication.dose);
      const currentDose = normalizeDose(existing.dose);
      if (incomingDose && currentDose && incomingDose !== currentDose) {
        alerts.push(
          buildAlert({
            type: "DOSE_MISMATCH",
            severity: "HIGH",
            key: `${incoming}-dose`,
            title: "La dosis mencionada es diferente a la registrada",
            description: `Ahora aparece ${medication.dose}, y en su historial constaba ${existing.dose}.`,
            evidence: [evidence],
            recommendedAction:
              "Confirme con el médico cuál es la dosis correcta a partir de hoy.",
          }),
        );
      }
    }

    // Frecuencia distinta.
    if (sameDrug && medication.frequency && existing.frequency) {
      const a = normalizeFrequency(medication.frequency);
      const b = normalizeFrequency(existing.frequency);
      if (a && b && a !== b) {
        alerts.push(
          buildAlert({
            type: "FREQUENCY_MISMATCH",
            severity: "MEDIUM",
            key: `${incoming}-frequency`,
            title: "La frecuencia mencionada es diferente a la registrada",
            description: `Ahora aparece "${medication.frequency}", y en su historial constaba "${existing.frequency}".`,
            evidence: [evidence],
            recommendedAction: "Confirme con el médico cada cuánto debe tomarlo.",
          }),
        );
      }
    }
  }

  return alerts;
}

/* ==========================================================================
   Regla 3 — Interacciones entre medicamentos
   ========================================================================== */

export function checkInteractions(
  medication: ExtractedMedication,
  context: PatientMedicalContext,
): MedicalSafetyAlert[] {
  const alerts: MedicalSafetyAlert[] = [];
  const incomingMatches = findDrugFamilies(medication.name);
  if (incomingMatches.length === 0) return alerts;
  const incomingFamilies = new Set(incomingMatches.map((m) => m.family.id));

  for (const existing of context.medications) {
    if (existing.status !== "ACTIVE" && existing.status !== "AS_NEEDED") continue;
    const existingMatches = findDrugFamilies(existing.name);
    const existingFamilies = new Set(existingMatches.map((m) => m.family.id));
    if (existingFamilies.size === 0) continue;

    for (const interaction of DRUG_INTERACTIONS) {
      const forward =
        incomingFamilies.has(interaction.familyA) && existingFamilies.has(interaction.familyB);
      const backward =
        incomingFamilies.has(interaction.familyB) && existingFamilies.has(interaction.familyA);
      if (!forward && !backward) continue;

      // Un fármaco que pertenece a las dos familias de la regla (la aspirina
      // es AINE y antiagregante a la vez) no interacciona consigo mismo.
      if (normalizeDrugName(existing.name) === normalizeDrugName(medication.name)) continue;

      alerts.push(
        buildAlert({
          type: "MEDICATION_INTERACTION",
          severity: mapInteractionSeverity(interaction.severity),
          key: `${interaction.id}-${normalizeDrugName(existing.name)}`,
          title: "Posible interacción entre medicamentos",
          description: `${capitalize(medication.name)} junto con ${existing.name}: ${interaction.effect}`,
          evidence: [
            {
              sourceType: "MEDICATION_RECORD",
              sourceId: existing.id,
              sourceDate: existing.startedAt,
              excerpt: [existing.name, existing.dose, existing.frequency]
                .filter(Boolean)
                .join(" · "),
              label: `Tratamiento activo: ${existing.name}`,
            },
            {
              sourceType: "DRUG_CATALOG",
              sourceId: interaction.id,
              label: "Interacción documentada",
              excerpt: interaction.effect,
            },
          ],
          recommendedAction: interaction.recommendation,
        }),
      );
    }
  }

  return alerts;
}

/* ==========================================================================
   Regla 4 — Contraindicación por condición del paciente
   ========================================================================== */

export function checkConditionContraindications(
  medication: ExtractedMedication,
  context: PatientMedicalContext,
): MedicalSafetyAlert[] {
  const alerts: MedicalSafetyAlert[] = [];
  const medName = normalizeDrugName(medication.name);
  const medFamilies = new Set(findDrugFamilies(medication.name).map((m) => m.family.id));

  const activeConditions = context.conditions.filter(
    (condition) => condition.status === "ACTIVE" || condition.status === "IN_REMISSION",
  );
  const conditionTerms = activeConditions.map((condition) => ({
    condition,
    normalized: condition.normalizedName || normalizeConditionName(condition.name),
  }));

  if (context.profile.isPregnant) {
    conditionTerms.push({
      condition: {
        id: "pregnancy",
        name: "Embarazo",
        normalizedName: "embarazo",
        status: "ACTIVE",
        criticalForEmergency: true,
        provenance: {
          source: "PATIENT_MANUAL",
          verified: "PATIENT_CONFIRMED",
          createdAt: context.profile.updatedAt,
          updatedAt: context.profile.updatedAt,
        },
      },
      normalized: "embarazo",
    });
  }

  for (const rule of CONDITION_CONTRAINDICATIONS) {
    const matchesDrug = rule.familyId
      ? medFamilies.has(rule.familyId)
      : (rule.drugNames ?? []).some((name) => normalizeDrugName(name) === medName);
    if (!matchesDrug) continue;

    for (const { condition, normalized } of conditionTerms) {
      const matchesCondition = rule.conditionKeywords.some(
        (keyword) => normalized.includes(keyword) || keyword.includes(normalized),
      );
      if (!matchesCondition) continue;

      alerts.push(
        buildAlert({
          type: "MISSING_CRITICAL_CONTEXT",
          severity: mapInteractionSeverity(rule.severity),
          key: `${rule.id}-${medName}`,
          title: `Precaución por su diagnóstico de ${rule.conditionLabel.toLowerCase()}`,
          description: `${capitalize(medication.name)} y ${rule.conditionLabel.toLowerCase()}: ${rule.effect}`,
          evidence: [
            {
              sourceType: "CONDITION_RECORD",
              sourceId: condition.id,
              sourceDate: condition.diagnosedAt,
              excerpt: condition.notes ?? condition.name,
              label: `Diagnóstico registrado: ${condition.name}`,
            },
          ],
          recommendedAction: rule.recommendation,
        }),
      );
    }
  }

  return alerts;
}

/* ==========================================================================
   Regla 5 — Calidad de la propia receta
   ========================================================================== */

export function checkPrescriptionQuality(
  medication: ExtractedMedication,
): MedicalSafetyAlert[] {
  const alerts: MedicalSafetyAlert[] = [];
  const medName = normalizeDrugName(medication.name);
  if (!medName) return alerts;

  const isKnown = findDrugFamilies(medication.name).length > 0;

  // Un fármaco fuera del catálogo NO es un fármaco seguro: es un fármaco que
  // no hemos podido revisar. La diferencia se dice en voz alta.
  if (!isKnown) {
    alerts.push(
      buildAlert({
        type: "REQUIRES_CONFIRMATION",
        severity: "LOW",
        intervention: "INFORMATION",
        key: `${medName}-unknown`,
        title: "No se pudo verificar este medicamento",
        description: `${capitalize(medication.name)} no está en el catálogo de referencia de Amaranto, así que no se revisaron interacciones ni conflictos con sus alergias. Esto no significa que sea seguro: significa que no se comprobó.`,
        evidence: [
          {
            sourceType: "DRUG_CATALOG",
            sourceId: "not-found",
            label: "Fuera del catálogo de referencia",
            excerpt: medication.name,
          },
        ],
        recommendedAction:
          "Comente al médico el resto de sus tratamientos y alergias para que él haga la verificación.",
      }),
    );
  }

  if (!medication.duration || medication.duration.trim() === "") {
    alerts.push(
      buildAlert({
        type: "MISSING_DURATION",
        severity: "LOW",
        key: `${medName}-duration`,
        title: "La receta no indica durante cuánto tiempo tomarlo",
        description: `No se detectó una duración para ${medication.name}.`,
        evidence: [
          {
            sourceType: "PRESCRIPTION",
            sourceId: "current",
            label: "Receta analizada",
            excerpt: [medication.name, medication.dose, medication.frequency]
              .filter(Boolean)
              .join(" · "),
          },
        ],
        recommendedAction: "Pregunte al médico durante cuántos días debe tomarlo.",
      }),
    );
  }

  if (!medication.dose || !medication.frequency) {
    alerts.push(
      buildAlert({
        type: "AMBIGUOUS_INSTRUCTIONS",
        severity: "MEDIUM",
        key: `${medName}-ambiguous`,
        title: "Faltan indicaciones claras",
        description: `Para ${medication.name} no se detectó ${
          !medication.dose && !medication.frequency
            ? "ni la dosis ni la frecuencia"
            : !medication.dose
              ? "la dosis"
              : "la frecuencia"
        }.`,
        evidence: [
          {
            sourceType: "PRESCRIPTION",
            sourceId: "current",
            label: "Receta analizada",
            excerpt: [medication.name, medication.dose, medication.frequency]
              .filter(Boolean)
              .join(" · "),
          },
        ],
        recommendedAction:
          "Pida al médico que anote la dosis exacta y cada cuántas horas debe tomarlo.",
      }),
    );
  }

  return alerts;
}

/* ==========================================================================
   Evaluación completa
   ========================================================================== */

/** Corre todas las reglas sobre un medicamento y devuelve las alertas únicas. */
export function evaluateMedication(
  medication: ExtractedMedication,
  context: PatientMedicalContext,
): MedicalSafetyAlert[] {
  return dedupeAlerts([
    ...checkAllergyConflicts(medication, context),
    ...checkDuplicatesAndMismatches(medication, context),
    ...checkInteractions(medication, context),
    ...checkConditionContraindications(medication, context),
    ...checkPrescriptionQuality(medication),
  ]);
}

export function evaluateMedications(
  medications: ExtractedMedication[],
  context: PatientMedicalContext,
): MedicalSafetyAlert[] {
  return dedupeAlerts(medications.flatMap((med) => evaluateMedication(med, context)));
}

/**
 * Dos reglas distintas pueden llegar a la misma conclusión. Se conserva la
 * más grave y se descarta la repetida: una alerta duplicada en pantalla
 * enseña al usuario a ignorar las alertas.
 */
function dedupeAlerts(alerts: MedicalSafetyAlert[]): MedicalSafetyAlert[] {
  const byKey = new Map<string, MedicalSafetyAlert>();
  const order: Record<AlertSeverity, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };

  for (const alert of alerts) {
    const key = `${alert.type}::${alert.title}::${alert.description}`;
    const previous = byKey.get(key);
    if (!previous || order[alert.severity] < order[previous.severity]) {
      byKey.set(key, alert);
    }
  }

  return [...byKey.values()].sort((a, b) => order[a.severity] - order[b.severity]);
}

/* ==========================================================================
   Utilidades de texto
   ========================================================================== */

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function severityWord(severity: string): string {
  switch (severity) {
    case "LIFE_THREATENING":
      return "potencialmente mortal";
    case "SEVERE":
      return "grave";
    case "MODERATE":
      return "moderada";
    default:
      return "registrada";
  }
}

function formatYear(isoDate: string): string {
  const parsed = new Date(isoDate);
  return Number.isNaN(parsed.getTime()) ? isoDate : String(parsed.getFullYear());
}

function formatDate(isoDate: string): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString("es-GT", { year: "numeric", month: "long", day: "numeric" });
}

/** "500 mg" y "500mg" son la misma dosis; "500 mg" y "1 g" no lo son. */
function normalizeDose(dose: string): string | null {
  const match = dose
    .toLowerCase()
    .replace(",", ".")
    .match(/(\d+(?:\.\d+)?)\s*(mg|mcg|g|ml|ui|u)\b/);
  if (!match) return null;
  const value = Number(match[1]);
  const unit = match[2];
  // Se normaliza todo a la unidad más pequeña para comparar de verdad.
  const inBase =
    unit === "g" ? value * 1000 : unit === "mcg" ? value / 1000 : value;
  const baseUnit = unit === "g" || unit === "mcg" ? "mg" : unit;
  return `${inBase}${baseUnit}`;
}

/** "cada 8 horas" y "c/8h" son la misma frecuencia. */
function normalizeFrequency(frequency: string): string | null {
  const text = frequency
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");

  const everyHours = text.match(/(?:cada|c\/)\s*(\d+)\s*(?:h|hr|hrs|horas?)/);
  if (everyHours) return `q${everyHours[1]}h`;

  const timesPerDay = text.match(/(\d+)\s*(?:veces?|x)\s*(?:al|por)?\s*dia/);
  if (timesPerDay) return `q${Math.round(24 / Number(timesPerDay[1]))}h`;

  if (/una vez (al|por) dia|cada 24|diaria|al dia/.test(text)) return "q24h";
  if (/dos veces (al|por) dia/.test(text)) return "q12h";
  if (/tres veces (al|por) dia/.test(text)) return "q8h";
  return null;
}
