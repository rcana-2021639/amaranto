import { findDrugFamilies, normalizeDrugName } from "@/lib/medical/drug-catalog";
import { sanitizeText } from "@/lib/security/validation";
import type {
  ExtractedAllergy,
  ExtractedDiagnosis,
  ExtractedLabResult,
  ExtractedMedication,
  MedicalDocumentAnalysis,
  MedicalDocumentType,
} from "@/types/medical";

/**
 * Extractor determinístico de documentos médicos.
 *
 * Lee recetas y resultados de laboratorio en español con heurísticas sobre el
 * texto plano. No es tan bueno como un modelo multimodal, y no pretende serlo:
 * es el suelo del sistema. Garantiza que subir una receta **siempre** produzca
 * algo revisable, aunque no haya clave de IA, aunque el proveedor esté caído y
 * aunque el usuario esté sin datos.
 *
 * Todo lo que devuelve nace con `requiresHumanReview: true`. Nada de aquí
 * entra al historial sin que una persona lo confirme.
 */

/* ==========================================================================
   Detección del tipo de documento
   ========================================================================== */

const TYPE_SIGNALS: Array<{ type: MedicalDocumentType; patterns: RegExp[]; weight: number }> = [
  { type: "PRESCRIPTION", patterns: [/\brp\/?\b/i, /\breceta\b/i, /prescripci[oó]n/i, /tomar\s+\d/i], weight: 3 },
  { type: "LAB_RESULT", patterns: [/laboratorio/i, /valor(es)?\s+de\s+referencia/i, /\bref\.?\s*[<>]/i, /resultado[s]?\s*:/i], weight: 3 },
  { type: "IMAGING_REPORT", patterns: [/radiograf[ií]a/i, /tomograf[ií]a/i, /resonancia/i, /ecograf[ií]a/i, /ultrasonido/i], weight: 3 },
  { type: "DISCHARGE_SUMMARY", patterns: [/epicrisis/i, /alta\s+hospitalaria/i, /resumen\s+de\s+egreso/i], weight: 3 },
  { type: "VACCINATION", patterns: [/vacuna/i, /esquema\s+de\s+vacunaci[oó]n/i, /dosis\s+de\s+refuerzo/i], weight: 3 },
  { type: "MEDICAL_ORDER", patterns: [/orden\s+m[eé]dica/i, /se\s+solicita/i], weight: 2 },
  { type: "CERTIFICATE", patterns: [/certificado\s+m[eé]dico/i, /constancia/i], weight: 2 },
  { type: "DIAGNOSIS", patterns: [/\bdx\b/i, /diagn[oó]stico\s*:/i, /impresi[oó]n\s+diagn[oó]stica/i], weight: 2 },
];

function detectDocumentType(text: string): { type: MedicalDocumentType; confidence: number } {
  const scores = new Map<MedicalDocumentType, number>();

  for (const signal of TYPE_SIGNALS) {
    for (const pattern of signal.patterns) {
      if (pattern.test(text)) {
        scores.set(signal.type, (scores.get(signal.type) ?? 0) + signal.weight);
      }
    }
  }

  if (scores.size === 0) return { type: "UNKNOWN", confidence: 0.2 };

  const ranked = [...scores.entries()].sort((a, b) => b[1] - a[1]);
  const [type, score] = ranked[0];
  const runnerUp = ranked[1]?.[1] ?? 0;

  // La confianza depende de cuánto gana el primero al segundo: si dos tipos
  // empatan, el sistema lo admite en vez de elegir al azar.
  const margin = score - runnerUp;
  const confidence = Math.min(0.92, 0.45 + margin * 0.12);
  return { type, confidence };
}

/* ==========================================================================
   Medicamentos
   ========================================================================== */

const DOSE_PATTERN = /(\d+(?:[.,]\d+)?)\s*(mg|mcg|g|ml|ui|u)\b/i;
const FREQUENCY_PATTERNS = [
  // Las alternativas van de más larga a más corta: con `h` primero, "cada 8
  // horas" se captura como "cada 8 h" y se pierde la palabra.
  /cada\s+(\d+)\s*(?:horas?|hrs?|h)\b/i,
  /c\/\s*(\d+)\s*(?:horas?|hrs?|h)\b/i,
  /(\d+)\s*veces?\s+(?:al|por)\s+d[ií]a/i,
  /una\s+vez\s+(?:al|por)\s+d[ií]a/i,
  /dos\s+veces\s+(?:al|por)\s+d[ií]a/i,
  /tres\s+veces\s+(?:al|por)\s+d[ií]a/i,
  /cada\s+(\d+)\s*d[ií]as?/i,
];
const DURATION_PATTERN = /(?:por|durante|x)\s+(\d+)\s*(d[ií]as?|semanas?|meses?)/i;
const ROUTE_PATTERNS: Array<[RegExp, string]> = [
  [/\b(v[ií]a\s+)?oral\b|\bv\.?o\.?\b/i, "ORAL"],
  [/\bintravenos[ao]\b|\bi\.?v\.?\b/i, "INTRAVENOUS"],
  [/\bintramuscular\b|\bi\.?m\.?\b/i, "INTRAMUSCULAR"],
  [/\bsubcut[aá]ne[ao]\b|\bs\.?c\.?\b/i, "SUBCUTANEOUS"],
  [/\bt[oó]pic[ao]\b|\bcrema\b|\bung[üu]ento\b/i, "TOPICAL"],
  [/\binhalad[ao]\b|\binhalador\b/i, "INHALED"],
  [/\boft[aá]lmic[ao]\b|\bgotas\s+(?:para\s+los\s+)?ojos\b/i, "OPHTHALMIC"],
];

/**
 * Recorre el texto línea a línea buscando fármacos conocidos.
 *
 * Se apoya en el catálogo en lugar de intentar adivinar qué palabra es un
 * medicamento: si el nombre no está en el catálogo, la línea se ignora aquí y
 * el motor de seguridad avisará por separado de lo que no pudo verificar.
 * Es preferible extraer de menos que inventar.
 */
function extractMedications(text: string): ExtractedMedication[] {
  const lines = text.split(/\r?\n/);
  const medications: ExtractedMedication[] = [];
  const seen = new Set<string>();

  lines.forEach((line, index) => {
    const cleaned = line.replace(/^\s*(?:\d+[.)]\s*|[-•*]\s*)/, "").trim();
    if (cleaned.length < 3) return;

    // Los nombres suelen ser la primera palabra "larga" de la línea.
    const candidates = cleaned
      .split(/[\s,;:/()]+/)
      .filter((word) => word.length >= 5 && /^[A-Za-zÁÉÍÓÚáéíóúÑñ]+$/.test(word))
      .slice(0, 4);

    for (const candidate of candidates) {
      const matches = findDrugFamilies(candidate);
      if (matches.length === 0) continue;

      const canonical = matches[0].matchedMember;
      if (seen.has(canonical)) continue;
      seen.add(canonical);

      // Las indicaciones suelen continuar en la línea siguiente.
      const scope = [cleaned, lines[index + 1] ?? ""].join(" ");

      const doseMatch = scope.match(DOSE_PATTERN);
      const durationMatch = scope.match(DURATION_PATTERN);
      const route = ROUTE_PATTERNS.find(([pattern]) => pattern.test(scope))?.[1];

      let frequency: string | undefined;
      for (const pattern of FREQUENCY_PATTERNS) {
        const match = scope.match(pattern);
        if (match) {
          frequency = match[0].trim();
          break;
        }
      }

      // La confianza refleja cuánta información acompañaba al nombre y si el
      // nombre venía escrito correctamente o hubo que corregir una errata.
      let confidence = matches[0].matchType === "exact" ? 0.82 : matches[0].matchType === "substring" ? 0.74 : 0.6;
      if (doseMatch) confidence += 0.06;
      if (frequency) confidence += 0.05;
      if (durationMatch) confidence += 0.04;

      medications.push({
        name: capitalize(canonical),
        dose: doseMatch ? `${doseMatch[1].replace(",", ".")} ${doseMatch[2].toLowerCase()}` : undefined,
        frequency,
        duration: durationMatch ? durationMatch[0].replace(/^(por|durante|x)\s+/i, "").trim() : undefined,
        route,
        confidence: Number(Math.min(confidence, 0.95).toFixed(2)),
      });
      break; // una línea, un medicamento
    }
  });

  return medications;
}

/* ==========================================================================
   Diagnósticos, alergias y laboratorio
   ========================================================================== */

function extractDiagnoses(text: string): ExtractedDiagnosis[] {
  const diagnoses: ExtractedDiagnosis[] = [];
  const patterns = [
    /(?:^|\n)\s*(?:dx|diagn[oó]stico|impresi[oó]n diagn[oó]stica)\s*:?\s*([^\n]{3,120})/gi,
    /(?:^|\n)\s*(?:motivo de consulta)\s*:?\s*([^\n]{3,120})/gi,
  ];

  for (const pattern of patterns) {
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(text)) !== null) {
      const name = sanitizeText(match[1], 120).replace(/[.;]+$/, "").trim();
      if (name.length < 3) continue;
      const code = name.match(/\b([A-Z]\d{2}(?:\.\d+)?)\b/)?.[1];
      diagnoses.push({
        name: code ? name.replace(code, "").trim() : name,
        code,
        confidence: 0.7,
      });
    }
  }

  return dedupeBy(diagnoses, (d) => d.name.toLowerCase());
}

function extractAllergies(text: string): ExtractedAllergy[] {
  const allergies: ExtractedAllergy[] = [];
  const pattern =
    /(?:alergi[ac]|hipersensibilidad|reacci[oó]n\s+(?:al[eé]rgica|de\s+hipersensibilidad))\s*(?:grave|severa|leve|moderada)?\s*(?:a|al|frente a)\s+([^\n.,;]{3,60})/gi;

  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    const substance = sanitizeText(match[1], 60).trim();
    if (substance.length < 3) continue;

    const context = text.slice(Math.max(0, match.index - 80), match.index + match[0].length + 80);
    const severity = /grave|severa|anafil|mortal/i.test(context)
      ? "SEVERE"
      : /moderada/i.test(context)
        ? "MODERATE"
        : /leve/i.test(context)
          ? "MILD"
          : undefined;

    allergies.push({
      substance: capitalize(substance),
      severity,
      confidence: findDrugFamilies(substance).length > 0 ? 0.85 : 0.65,
    });
  }

  return dedupeBy(allergies, (a) => a.substance.toLowerCase());
}

function extractLabResults(text: string): ExtractedLabResult[] {
  const results: ExtractedLabResult[] = [];
  // "Nombre del estudio: 18.4 kU/L (Ref. < 0.35) ALTO"
  const pattern =
    /^\s*([A-Za-zÁÉÍÓÚáéíóúÑñ0-9][^\n:]{2,60}?)\s*:\s*([<>]?\s*\d+(?:[.,]\d+)?)\s*([A-Za-z/%µ]+(?:\/[A-Za-z]+)?)?\s*(?:\(?\s*(?:ref\.?|referencia|valor(?:es)? normal(?:es)?)\s*:?\s*([^)\n]{1,40})\)?)?\s*(alto|bajo|normal|high|low)?/gim;

  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    const [, rawName, rawValue, unit, reference, rawStatus] = match;
    const testName = sanitizeText(rawName, 80).trim();

    // Filtra falsos positivos: "Paciente: Daniel Morales" no es un estudio.
    if (/^(paciente|fecha|nombre|edad|sexo|m[eé]dico|doctor|dra?|clinica|cl[ií]nica|hospital|tel[eé]fono|direcci[oó]n|dx|rp)\b/i.test(testName)) {
      continue;
    }
    if (!unit && !reference && !rawStatus) continue;

    const numeric = Number(rawValue.replace(/[<>\s]/g, "").replace(",", "."));
    const status =
      rawStatus && /alto|high/i.test(rawStatus)
        ? "HIGH"
        : rawStatus && /bajo|low/i.test(rawStatus)
          ? "LOW"
          : rawStatus
            ? "NORMAL"
            : "UNKNOWN";

    results.push({
      testName,
      value: rawValue.trim(),
      unit: unit?.trim(),
      referenceRange: reference ? sanitizeText(reference, 40).trim() : undefined,
      status,
      confidence: Number.isFinite(numeric) && unit ? 0.8 : 0.6,
    });
  }

  return dedupeBy(results, (r) => r.testName.toLowerCase());
}

/* ==========================================================================
   Metadatos
   ========================================================================== */

function extractMetadata(text: string) {
  // Sin flag `i` a propósito: el nombre debe venir capitalizado para que sea
  // un nombre y no una palabra suelta. Por eso el tratamiento se enumera
  // carácter a carácter en vez de usar insensibilidad global.
  const providerName = text.match(
    /\b(?:[Dd][Rr][Aa]?|[Dd]octor(?:a)?|[Ll]ic)\.?\s+([A-ZÁÉÍÓÚÑ][\wÁÉÍÓÚÑáéíóúñ]+(?:\s+[A-ZÁÉÍÓÚÑ][\wÁÉÍÓÚÑáéíóúñ]+){0,2})/,
  )?.[1];

  const clinicName = text.match(
    /^\s*((?:cl[ií]nica|hospital|laboratorio|centro m[eé]dico|sanatorio)[^\n]{2,60})/im,
  )?.[1];

  const patientName = text.match(/\bpaciente\s*:?\s*([^\n]{3,60})/i)?.[1];

  const dateMatch = text.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/);
  let documentDate: string | undefined;
  if (dateMatch) {
    const [, d, m, y] = dateMatch;
    const year = y.length === 2 ? `20${y}` : y;
    const iso = `${year}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
    if (!Number.isNaN(Date.parse(iso))) documentDate = iso;
  }

  return {
    providerName: providerName ? sanitizeText(providerName, 80).trim() : undefined,
    clinicName: clinicName ? sanitizeText(clinicName, 80).trim() : undefined,
    patientName: patientName ? sanitizeText(patientName, 80).trim() : undefined,
    documentDate,
  };
}

/* ==========================================================================
   Punto de entrada
   ========================================================================== */

export function analyzeDocumentDeterministically(rawText: string): MedicalDocumentAnalysis {
  const text = sanitizeText(rawText, 60_000);
  const { type, confidence: typeConfidence } = detectDocumentType(text);
  const metadata = extractMetadata(text);

  const medications = extractMedications(text);
  const diagnoses = extractDiagnoses(text);
  const allergies = extractAllergies(text);
  const labResults = extractLabResults(text);

  const recommendations = matchAll(
    text,
    /(?:^|\n)\s*(?:se recomienda|recomendaci[oó]n(?:es)?|indicaciones?)\s*:?\s*([^\n]{5,160})/gi,
  );
  const followUpInstructions = matchAll(
    text,
    /(?:^|\n)?\s*((?:control|regresar|volver|cita)\s+[^\n.]{5,120})/gi,
  );
  const procedures = matchAll(
    text,
    /(?:^|\n)\s*(?:procedimiento|cirug[ií]a|intervenci[oó]n)\s*:?\s*([^\n]{3,100})/gi,
  );

  const warnings: string[] = [];
  if (medications.length === 0 && type === "PRESCRIPTION") {
    warnings.push(
      "Se identificó una receta pero no se pudo leer ningún medicamento con seguridad. Revise el documento y añada los datos a mano.",
    );
  }
  if (text.length < 60) {
    warnings.push("El texto extraído es muy corto. La imagen puede estar borrosa o mal encuadrada.");
  }
  if (medications.some((med) => !med.dose)) {
    warnings.push("Algún medicamento quedó sin dosis legible.");
  }

  const extractionSignals = [
    medications.length > 0,
    diagnoses.length > 0,
    allergies.length > 0,
    labResults.length > 0,
    Boolean(metadata.documentDate),
  ].filter(Boolean).length;

  const confidence = Number(
    Math.min(0.85, typeConfidence * 0.4 + (extractionSignals / 5) * 0.6).toFixed(2),
  );

  return {
    documentType: type,
    title: buildTitle(type, metadata),
    documentDate: metadata.documentDate,
    providerName: metadata.providerName,
    clinicName: metadata.clinicName,
    patientName: metadata.patientName,
    medications,
    diagnoses,
    allergies,
    labResults,
    procedures,
    recommendations,
    followUpInstructions,
    rawText: text,
    summary: buildSummary(type, medications, diagnoses, labResults),
    confidence,
    // Innegociable: la lectura automática nunca es definitiva.
    requiresHumanReview: true,
    detectedWarnings: warnings,
    engine: "DETERMINISTIC",
  };
}

const TYPE_LABELS: Record<MedicalDocumentType, string> = {
  PRESCRIPTION: "Receta médica",
  LAB_RESULT: "Resultado de laboratorio",
  DIAGNOSIS: "Diagnóstico",
  MEDICAL_REPORT: "Informe médico",
  IMAGING_REPORT: "Informe de imagen",
  VACCINATION: "Registro de vacunación",
  DISCHARGE_SUMMARY: "Epicrisis",
  MEDICAL_ORDER: "Orden médica",
  CERTIFICATE: "Certificado médico",
  HANDWRITTEN_NOTE: "Nota manuscrita",
  UNKNOWN: "Documento médico",
};

function buildTitle(
  type: MedicalDocumentType,
  metadata: ReturnType<typeof extractMetadata>,
): string {
  const base = TYPE_LABELS[type];
  if (metadata.clinicName) return `${base} · ${metadata.clinicName}`;
  if (metadata.providerName) return `${base} · ${metadata.providerName}`;
  return base;
}

function buildSummary(
  type: MedicalDocumentType,
  medications: ExtractedMedication[],
  diagnoses: ExtractedDiagnosis[],
  labResults: ExtractedLabResult[],
): string {
  const parts: string[] = [TYPE_LABELS[type] + "."];
  if (diagnoses.length > 0) parts.push(`Diagnóstico mencionado: ${diagnoses[0].name}.`);
  if (medications.length > 0) {
    parts.push(
      `${medications.length === 1 ? "Medicamento detectado" : `${medications.length} medicamentos detectados`}: ${medications
        .map((m) => m.name)
        .join(", ")}.`,
    );
  }
  if (labResults.length > 0) {
    parts.push(`${labResults.length} resultado(s) de laboratorio detectados.`);
  }
  parts.push("Revise y confirme los datos antes de guardarlos.");
  return parts.join(" ");
}

/* ---------- utilidades ---------- */

function matchAll(text: string, pattern: RegExp): string[] {
  const found: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    const value = sanitizeText(match[1], 160).replace(/[.;]+$/, "").trim();
    if (value.length >= 4) found.push(value);
  }
  return [...new Set(found)];
}

function dedupeBy<T>(items: T[], key: (item: T) => string): T[] {
  const map = new Map<string, T>();
  for (const item of items) {
    const k = key(item);
    if (!map.has(k)) map.set(k, item);
  }
  return [...map.values()];
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export { normalizeDrugName };
