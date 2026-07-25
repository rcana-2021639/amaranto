/**
 * Catálogo farmacológico curado.
 *
 * ALCANCE, dicho sin rodeos: esto **no** es una base farmacológica universal
 * ni pretende serlo. Es un conjunto acotado y revisable de familias, sinónimos,
 * interacciones bien documentadas y contraindicaciones por condición, elegido
 * porque cubre lo que de verdad aparece en una receta de atención primaria en
 * Latinoamérica.
 *
 * Su función es que el motor determinístico pueda **señalar** algo concreto y
 * enseñar por qué. Nunca decide. Cuando el catálogo no conoce un fármaco, el
 * sistema lo dice abiertamente en vez de callar, porque un silencio aquí se
 * interpreta como "todo bien" y eso sería peor que no tener catálogo.
 *
 * Para ampliarlo: añadir entradas a DRUG_FAMILIES / INTERACTIONS /
 * CONDITION_CONTRAINDICATIONS. Las pruebas de `medication-safety` cubren las
 * reglas, así que una ampliación mal formada falla en el build.
 */

export type InteractionSeverity = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";

/* ==========================================================================
   Normalización
   ========================================================================== */

/**
 * Reduce un nombre comercial o mal escrito a una forma comparable.
 * "AMOXICILINA 500mg cáps." → "amoxicilina"
 */
export function normalizeDrugName(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\b\d+([.,]\d+)?\s*(mg|mcg|g|ml|ui|u|%)\b/g, " ")
    .replace(
      /\b(tab|tabs|tableta|tabletas|cap|caps|capsula|capsulas|comprimido|comprimidos|jarabe|suspension|solucion|ampolla|ampollas|inyectable|crema|unguento|gotas|sobre|sobres|vial|via|oral|iv|im|sc|sl)\b/g,
      " ",
    )
    .replace(/[^a-z0-9\s/+-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Distancia de Levenshtein acotada: detecta erratas de OCR y de dictado. */
export function editDistance(a: string, b: string, max = 3): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    let rowMin = curr[0];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      rowMin = Math.min(rowMin, curr[j]);
    }
    if (rowMin > max) return max + 1;
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

/* ==========================================================================
   Familias farmacológicas
   ========================================================================== */

export interface DrugFamily {
  id: string;
  label: string;
  /** Nombres normalizados de principios activos y marcas frecuentes. */
  members: string[];
  /** Otras familias con reactividad cruzada relevante en alergias. */
  crossReactiveWith?: Array<{ familyId: string; note: string; severity: InteractionSeverity }>;
}

export const DRUG_FAMILIES: DrugFamily[] = [
  {
    id: "penicillins",
    label: "Penicilinas",
    members: [
      "penicilina",
      "penicilina g",
      "penicilina v",
      "bencilpenicilina",
      "amoxicilina",
      "amoxicilina/acido clavulanico",
      "amoxicilina + acido clavulanico",
      "amoxiclav",
      "augmentin",
      "ampicilina",
      "ampicilina/sulbactam",
      "dicloxacilina",
      "cloxacilina",
      "oxacilina",
      "nafcilina",
      "piperacilina",
      "piperacilina/tazobactam",
      "ticarcilina",
    ],
    crossReactiveWith: [
      {
        familyId: "cephalosporins",
        note: "Las cefalosporinas comparten el anillo betalactámico. La reactividad cruzada real es baja, pero se documenta y debe confirmarse con el médico.",
        severity: "MEDIUM",
      },
      {
        familyId: "carbapenems",
        note: "Comparten el anillo betalactámico con las penicilinas.",
        severity: "MEDIUM",
      },
    ],
  },
  {
    id: "cephalosporins",
    label: "Cefalosporinas",
    members: [
      "cefalexina",
      "cefadroxilo",
      "cefazolina",
      "cefuroxima",
      "cefaclor",
      "cefixima",
      "ceftriaxona",
      "cefotaxima",
      "ceftazidima",
      "cefepima",
      "cefpodoxima",
    ],
    crossReactiveWith: [
      {
        familyId: "penicillins",
        note: "Comparte el anillo betalactámico con las penicilinas.",
        severity: "MEDIUM",
      },
    ],
  },
  {
    id: "carbapenems",
    label: "Carbapenémicos",
    members: ["meropenem", "imipenem", "ertapenem", "doripenem"],
  },
  {
    id: "sulfonamides",
    label: "Sulfonamidas",
    members: [
      "sulfametoxazol",
      "trimetoprima/sulfametoxazol",
      "trimetoprima + sulfametoxazol",
      "cotrimoxazol",
      "sulfadiazina",
      "sulfasalazina",
      "bactrim",
    ],
  },
  {
    id: "macrolides",
    label: "Macrólidos",
    members: ["azitromicina", "eritromicina", "claritromicina", "espiramicina"],
  },
  {
    id: "quinolones",
    label: "Quinolonas",
    members: [
      "ciprofloxacino",
      "ciprofloxacina",
      "levofloxacino",
      "levofloxacina",
      "moxifloxacino",
      "norfloxacino",
      "ofloxacino",
    ],
  },
  {
    id: "tetracyclines",
    label: "Tetraciclinas",
    members: ["doxiciclina", "tetraciclina", "minociclina", "tigeciclina"],
  },
  {
    id: "aminoglycosides",
    label: "Aminoglucósidos",
    members: ["gentamicina", "amikacina", "tobramicina", "estreptomicina", "neomicina"],
  },
  {
    id: "nsaids",
    label: "Antiinflamatorios no esteroideos (AINE)",
    members: [
      "ibuprofeno",
      "naproxeno",
      "diclofenaco",
      "ketorolaco",
      "ketoprofeno",
      "meloxicam",
      "piroxicam",
      "indometacina",
      "celecoxib",
      "acido acetilsalicilico",
      "aspirina",
      "nimesulida",
    ],
  },
  {
    id: "opioids",
    label: "Opioides",
    members: [
      "morfina",
      "tramadol",
      "codeina",
      "fentanilo",
      "oxicodona",
      "hidrocodona",
      "metadona",
      "buprenorfina",
      "meperidina",
      "petidina",
    ],
  },
  {
    id: "benzodiazepines",
    label: "Benzodiacepinas",
    members: [
      "diazepam",
      "clonazepam",
      "alprazolam",
      "lorazepam",
      "midazolam",
      "bromazepam",
      "clobazam",
    ],
  },
  {
    id: "anticonvulsants",
    label: "Anticonvulsivantes",
    members: [
      "levetiracetam",
      "carbamazepina",
      "oxcarbazepina",
      "fenitoina",
      "acido valproico",
      "valproato",
      "divalproex",
      "lamotrigina",
      "topiramato",
      "fenobarbital",
      "gabapentina",
      "pregabalina",
      "zonisamida",
    ],
  },
  {
    id: "insulins",
    label: "Insulinas",
    members: [
      "insulina",
      "insulina rapida",
      "insulina de accion rapida",
      "insulina lispro",
      "insulina aspart",
      "insulina glulisina",
      "insulina regular",
      "insulina nph",
      "insulina glargina",
      "insulina detemir",
      "insulina degludec",
    ],
  },
  {
    id: "oral-antidiabetics",
    label: "Antidiabéticos orales",
    members: [
      "metformina",
      "glibenclamida",
      "glimepirida",
      "gliclazida",
      "sitagliptina",
      "linagliptina",
      "empagliflozina",
      "dapagliflozina",
      "pioglitazona",
    ],
  },
  {
    id: "anticoagulants",
    label: "Anticoagulantes",
    members: [
      "warfarina",
      "acenocumarol",
      "rivaroxaban",
      "apixaban",
      "dabigatran",
      "edoxaban",
      "heparina",
      "enoxaparina",
    ],
  },
  {
    id: "antiplatelets",
    label: "Antiagregantes plaquetarios",
    members: ["clopidogrel", "aspirina", "acido acetilsalicilico", "ticagrelor", "prasugrel"],
  },
  {
    id: "statins",
    label: "Estatinas",
    members: ["atorvastatina", "simvastatina", "rosuvastatina", "pravastatina", "lovastatina"],
  },
  {
    id: "ace-inhibitors",
    label: "Inhibidores de la ECA",
    members: ["enalapril", "lisinopril", "captopril", "ramipril", "perindopril", "quinapril"],
  },
  {
    id: "arbs",
    label: "Antagonistas del receptor de angiotensina II",
    members: ["losartan", "valsartan", "telmisartan", "irbesartan", "candesartan", "olmesartan"],
  },
  {
    id: "beta-blockers-nonselective",
    label: "Betabloqueantes no selectivos",
    members: ["propranolol", "nadolol", "timolol", "sotalol", "carvedilol"],
  },
  {
    id: "beta-blockers-selective",
    label: "Betabloqueantes cardioselectivos",
    members: ["metoprolol", "atenolol", "bisoprolol", "nebivolol"],
  },
  {
    id: "corticosteroids",
    label: "Corticosteroides",
    members: [
      "prednisona",
      "prednisolona",
      "dexametasona",
      "hidrocortisona",
      "metilprednisolona",
      "betametasona",
      "budesonida",
    ],
  },
  {
    id: "ppi",
    label: "Inhibidores de la bomba de protones",
    members: ["omeprazol", "esomeprazol", "pantoprazol", "lansoprazol", "rabeprazol"],
  },
  {
    id: "ssri",
    label: "Inhibidores selectivos de recaptación de serotonina",
    members: ["sertralina", "fluoxetina", "escitalopram", "citalopram", "paroxetina", "fluvoxamina"],
  },
  {
    id: "snri",
    label: "Inhibidores de recaptación de serotonina y noradrenalina",
    members: ["venlafaxina", "desvenlafaxina", "duloxetina"],
  },
  {
    id: "maoi",
    label: "Inhibidores de la monoaminooxidasa",
    members: ["fenelzina", "tranilcipromina", "selegilina", "moclobemida", "isocarboxazida"],
  },
  {
    id: "antihistamines",
    label: "Antihistamínicos",
    members: [
      "loratadina",
      "desloratadina",
      "cetirizina",
      "levocetirizina",
      "difenhidramina",
      "clorfeniramina",
      "hidroxizina",
    ],
  },
  {
    id: "diuretics",
    label: "Diuréticos",
    members: [
      "furosemida",
      "hidroclorotiazida",
      "clortalidona",
      "espironolactona",
      "indapamida",
      "torasemida",
    ],
  },
  {
    id: "analgesics-other",
    label: "Analgésicos y antipiréticos",
    members: ["paracetamol", "acetaminofen", "metamizol", "dipirona"],
  },
  {
    id: "lithium",
    label: "Litio",
    members: ["litio", "carbonato de litio"],
  },
  {
    id: "retinoids",
    label: "Retinoides",
    members: ["isotretinoina", "acitretina", "tretinoina"],
  },
  {
    id: "bronchodilators",
    label: "Broncodilatadores",
    members: ["salbutamol", "albuterol", "salmeterol", "formoterol", "ipratropio", "tiotropio"],
  },
];

/* ==========================================================================
   Índices de búsqueda
   ========================================================================== */

const MEMBER_INDEX = new Map<string, DrugFamily[]>();
for (const family of DRUG_FAMILIES) {
  for (const member of family.members) {
    const list = MEMBER_INDEX.get(member) ?? [];
    list.push(family);
    MEMBER_INDEX.set(member, list);
  }
}

export const ALL_KNOWN_DRUGS: string[] = [...MEMBER_INDEX.keys()];

export interface DrugMatch {
  family: DrugFamily;
  matchedMember: string;
  /** `exact` cuando coincide literalmente; `fuzzy` cuando se corrigió una errata. */
  matchType: "exact" | "substring" | "fuzzy";
  distance: number;
}

/**
 * Encuentra a qué familias pertenece un fármaco.
 * Devuelve lista vacía si el catálogo no lo conoce — y quien llame **debe**
 * tratar ese caso explícitamente, no asumir que no hay riesgo.
 */
export function findDrugFamilies(rawName: string): DrugMatch[] {
  const name = normalizeDrugName(rawName);
  if (!name) return [];

  const exact = MEMBER_INDEX.get(name);
  if (exact) {
    return exact.map((family) => ({
      family,
      matchedMember: name,
      matchType: "exact" as const,
      distance: 0,
    }));
  }

  const matches: DrugMatch[] = [];
  const seen = new Set<string>();

  // Coincidencia por contención: cubre combinaciones como
  // "amoxicilina/acido clavulanico" escritas de formas distintas.
  for (const [member, families] of MEMBER_INDEX) {
    if (member.length < 5) continue;
    if (name.includes(member) || member.includes(name)) {
      for (const family of families) {
        if (seen.has(family.id)) continue;
        seen.add(family.id);
        matches.push({ family, matchedMember: member, matchType: "substring", distance: 0 });
      }
    }
  }
  if (matches.length > 0) return matches;

  // Última pasada: erratas de OCR ("amoxilina", "levotiracetam").
  const tolerance = name.length <= 7 ? 1 : 2;
  let best: DrugMatch | null = null;
  for (const [member, families] of MEMBER_INDEX) {
    if (member.includes(" ") || member.includes("/")) continue;
    const distance = editDistance(name, member, tolerance);
    if (distance <= tolerance && (!best || distance < best.distance)) {
      best = { family: families[0], matchedMember: member, matchType: "fuzzy", distance };
    }
  }
  if (best) {
    const families = MEMBER_INDEX.get(best.matchedMember) ?? [];
    return families.map((family) => ({ ...best!, family }));
  }

  return [];
}

export function isKnownDrug(rawName: string): boolean {
  return findDrugFamilies(rawName).length > 0;
}

export function getFamilyById(id: string): DrugFamily | undefined {
  return DRUG_FAMILIES.find((family) => family.id === id);
}

/* ==========================================================================
   Interacciones entre familias
   ========================================================================== */

export interface DrugInteraction {
  id: string;
  familyA: string;
  familyB: string;
  severity: InteractionSeverity;
  /** Qué ocurre, en lenguaje que un paciente entienda. */
  effect: string;
  /** Qué debería preguntar o hacer. Nunca "suspenda su tratamiento". */
  recommendation: string;
}

export const DRUG_INTERACTIONS: DrugInteraction[] = [
  {
    id: "opioid-benzo",
    familyA: "opioids",
    familyB: "benzodiazepines",
    severity: "CRITICAL",
    effect:
      "La combinación de un opioide con una benzodiacepina puede deprimir la respiración de forma grave, sobre todo al dormir.",
    recommendation:
      "Confirme con el médico que conoce ambos tratamientos y que la combinación está indicada en su caso.",
  },
  {
    id: "ssri-maoi",
    familyA: "ssri",
    familyB: "maoi",
    severity: "CRITICAL",
    effect:
      "Asociar un ISRS con un IMAO puede desencadenar un síndrome serotoninérgico, que es una urgencia médica.",
    recommendation: "Comunique de inmediato al médico que toma ambos medicamentos.",
  },
  {
    id: "snri-maoi",
    familyA: "snri",
    familyB: "maoi",
    severity: "CRITICAL",
    effect: "Riesgo de síndrome serotoninérgico por acumulación de serotonina.",
    recommendation: "Comunique de inmediato al médico que toma ambos medicamentos.",
  },
  {
    id: "anticoag-nsaid",
    familyA: "anticoagulants",
    familyB: "nsaids",
    severity: "HIGH",
    effect:
      "Los antiinflamatorios aumentan el riesgo de sangrado en personas anticoaguladas, especialmente digestivo.",
    recommendation:
      "Pregunte al médico si existe un analgésico alternativo compatible con su anticoagulante.",
  },
  {
    id: "anticoag-antiplatelet",
    familyA: "anticoagulants",
    familyB: "antiplatelets",
    severity: "HIGH",
    effect: "Sumar anticoagulante y antiagregante multiplica el riesgo de hemorragia.",
    recommendation: "Confirme con el médico que esta combinación es intencional y está vigilada.",
  },
  {
    id: "ssri-opioid-tramadol",
    familyA: "ssri",
    familyB: "opioids",
    severity: "HIGH",
    effect:
      "Algunos opioides, en particular el tramadol, aumentan la serotonina y pueden provocar un síndrome serotoninérgico junto a un ISRS.",
    recommendation: "Pregunte si existe un analgésico sin efecto serotoninérgico para su caso.",
  },
  {
    id: "ace-arb",
    familyA: "ace-inhibitors",
    familyB: "arbs",
    severity: "HIGH",
    effect:
      "Combinar un IECA con un ARA-II aumenta el riesgo de daño renal y de potasio elevado sin aportar beneficio en la mayoría de casos.",
    recommendation: "Confirme con el médico si debe tomar ambos o solo uno.",
  },
  {
    id: "statin-macrolide",
    familyA: "statins",
    familyB: "macrolides",
    severity: "HIGH",
    effect:
      "La claritromicina y la eritromicina elevan la concentración de algunas estatinas y aumentan el riesgo de daño muscular.",
    recommendation:
      "Pregunte si debe ajustar o pausar la estatina mientras dure el antibiótico, y avise si aparece dolor muscular intenso.",
  },
  {
    id: "nsaid-ace-diuretic",
    familyA: "nsaids",
    familyB: "ace-inhibitors",
    severity: "HIGH",
    effect:
      "Los antiinflamatorios reducen el efecto de los antihipertensivos y, junto a un IECA y un diurético, pueden dañar el riñón.",
    recommendation: "Pregunte por una alternativa analgésica y por el control de su función renal.",
  },
  {
    id: "lithium-nsaid",
    familyA: "lithium",
    familyB: "nsaids",
    severity: "HIGH",
    effect: "Los antiinflamatorios elevan los niveles de litio y pueden provocar intoxicación.",
    recommendation: "Consulte antes de tomar antiinflamatorios y pregunte por control de niveles.",
  },
  {
    id: "betablocker-insulin",
    familyA: "beta-blockers-nonselective",
    familyB: "insulins",
    severity: "MEDIUM",
    effect:
      "Los betabloqueantes no selectivos pueden enmascarar los síntomas de una bajada de azúcar.",
    recommendation:
      "Pregunte cómo reconocer una hipoglucemia si toma este medicamento y con qué frecuencia medir su glucosa.",
  },
  {
    id: "clopidogrel-ppi",
    familyA: "antiplatelets",
    familyB: "ppi",
    severity: "MEDIUM",
    effect:
      "El omeprazol puede reducir el efecto del clopidogrel. Otros protectores gástricos interfieren menos.",
    recommendation: "Pregunte si le conviene un protector gástrico distinto.",
  },
  {
    id: "quinolone-antacid",
    familyA: "quinolones",
    familyB: "ppi",
    severity: "LOW",
    effect: "Los antiácidos y protectores reducen la absorción de las quinolonas.",
    recommendation: "Pregunte cuántas horas debe separar la toma de ambos medicamentos.",
  },
  {
    id: "tetracycline-antacid",
    familyA: "tetracyclines",
    familyB: "ppi",
    severity: "LOW",
    effect: "Los antiácidos reducen la absorción de las tetraciclinas.",
    recommendation: "Pregunte cuántas horas debe separar la toma de ambos medicamentos.",
  },
  {
    id: "corticosteroid-nsaid",
    familyA: "corticosteroids",
    familyB: "nsaids",
    severity: "MEDIUM",
    effect: "Juntos aumentan el riesgo de úlcera y sangrado digestivo.",
    recommendation: "Pregunte si necesita protección gástrica mientras tome ambos.",
  },
  {
    id: "carbamazepine-anticoagulant",
    familyA: "anticonvulsants",
    familyB: "anticoagulants",
    severity: "MEDIUM",
    effect:
      "Algunos anticonvulsivantes, como la carbamazepina y la fenitoína, alteran el efecto de los anticoagulantes.",
    recommendation: "Pregunte si necesita controles más frecuentes de coagulación.",
  },
];

/* ==========================================================================
   Contraindicaciones por condición
   ========================================================================== */

export interface ConditionContraindication {
  id: string;
  /** Términos normalizados que identifican la condición en el historial. */
  conditionKeywords: string[];
  conditionLabel: string;
  familyId?: string;
  drugNames?: string[];
  severity: InteractionSeverity;
  effect: string;
  recommendation: string;
}

export const CONDITION_CONTRAINDICATIONS: ConditionContraindication[] = [
  {
    id: "asthma-nonselective-bb",
    conditionKeywords: ["asma", "asma bronquial", "epoc"],
    conditionLabel: "Asma",
    familyId: "beta-blockers-nonselective",
    severity: "HIGH",
    effect:
      "Los betabloqueantes no selectivos pueden cerrar las vías respiratorias en personas con asma.",
    recommendation:
      "Confirme con el médico que conoce su asma y pregunte si existe una alternativa cardioselectiva.",
  },
  {
    id: "asthma-nsaid",
    conditionKeywords: ["asma"],
    conditionLabel: "Asma",
    familyId: "nsaids",
    severity: "MEDIUM",
    effect:
      "Una parte de las personas con asma presenta broncoespasmo con antiinflamatorios, sobre todo con aspirina.",
    recommendation: "Comente si alguna vez ha tenido dificultad para respirar tras tomar un AINE.",
  },
  {
    id: "epilepsy-tramadol",
    conditionKeywords: ["epilepsia", "convulsiones", "crisis epilepticas"],
    conditionLabel: "Epilepsia",
    drugNames: ["tramadol", "bupropion"],
    severity: "HIGH",
    effect: "Estos medicamentos bajan el umbral convulsivo y pueden facilitar una crisis.",
    recommendation:
      "Recuerde al médico su diagnóstico de epilepsia y pregunte por una alternativa.",
  },
  {
    id: "pregnancy-ace-arb",
    conditionKeywords: ["embarazo", "gestacion", "embarazada"],
    conditionLabel: "Embarazo",
    familyId: "ace-inhibitors",
    severity: "CRITICAL",
    effect: "Los IECA están contraindicados en el embarazo por daño fetal.",
    recommendation: "Informe de inmediato al médico que está embarazada.",
  },
  {
    id: "pregnancy-arb",
    conditionKeywords: ["embarazo", "gestacion", "embarazada"],
    conditionLabel: "Embarazo",
    familyId: "arbs",
    severity: "CRITICAL",
    effect: "Los ARA-II están contraindicados en el embarazo por daño fetal.",
    recommendation: "Informe de inmediato al médico que está embarazada.",
  },
  {
    id: "pregnancy-retinoid",
    conditionKeywords: ["embarazo", "gestacion", "embarazada"],
    conditionLabel: "Embarazo",
    familyId: "retinoids",
    severity: "CRITICAL",
    effect: "Los retinoides son teratogénicos: provocan malformaciones graves.",
    recommendation: "Informe de inmediato al médico y no inicie el tratamiento sin confirmarlo.",
  },
  {
    id: "pregnancy-anticoagulant",
    conditionKeywords: ["embarazo", "gestacion", "embarazada"],
    conditionLabel: "Embarazo",
    drugNames: ["warfarina", "acenocumarol"],
    severity: "CRITICAL",
    effect: "Los anticoagulantes cumarínicos son teratogénicos.",
    recommendation: "Informe de inmediato al médico que está embarazada.",
  },
  {
    id: "kidney-nsaid",
    conditionKeywords: ["insuficiencia renal", "enfermedad renal cronica", "nefropatia"],
    conditionLabel: "Enfermedad renal",
    familyId: "nsaids",
    severity: "HIGH",
    effect: "Los antiinflamatorios pueden empeorar la función renal.",
    recommendation: "Recuerde al médico su diagnóstico renal antes de iniciar un AINE.",
  },
  {
    id: "kidney-metformin",
    conditionKeywords: ["insuficiencia renal", "enfermedad renal cronica"],
    conditionLabel: "Enfermedad renal",
    drugNames: ["metformina"],
    severity: "HIGH",
    effect:
      "La metformina requiere ajuste o suspensión según la función renal por riesgo de acidosis láctica.",
    recommendation: "Pregunte si su función renal permite continuar con metformina.",
  },
  {
    id: "ulcer-nsaid",
    conditionKeywords: ["ulcera peptica", "ulcera gastrica", "gastritis erosiva", "sangrado digestivo"],
    conditionLabel: "Úlcera o sangrado digestivo",
    familyId: "nsaids",
    severity: "HIGH",
    effect: "Los antiinflamatorios pueden reactivar una úlcera y provocar sangrado.",
    recommendation: "Recuerde su antecedente digestivo y pregunte por una alternativa.",
  },
  {
    id: "diabetes-corticosteroid",
    conditionKeywords: ["diabetes", "diabetes tipo 1", "diabetes tipo 2", "diabetes mellitus"],
    conditionLabel: "Diabetes",
    familyId: "corticosteroids",
    severity: "MEDIUM",
    effect: "Los corticosteroides elevan la glucosa y pueden descompensar una diabetes.",
    recommendation:
      "Pregunte con qué frecuencia debe medir su glucosa mientras dure este tratamiento.",
  },
  {
    id: "heart-failure-nsaid",
    conditionKeywords: ["insuficiencia cardiaca", "falla cardiaca"],
    conditionLabel: "Insuficiencia cardíaca",
    familyId: "nsaids",
    severity: "HIGH",
    effect: "Los antiinflamatorios retienen líquido y pueden descompensar una insuficiencia cardíaca.",
    recommendation: "Recuerde su diagnóstico cardíaco y pregunte por otra opción analgésica.",
  },
  {
    id: "myasthenia-aminoglycoside",
    conditionKeywords: ["miastenia", "miastenia gravis"],
    conditionLabel: "Miastenia gravis",
    familyId: "aminoglycosides",
    severity: "HIGH",
    effect: "Los aminoglucósidos pueden agravar la debilidad muscular en la miastenia.",
    recommendation: "Informe al médico de su diagnóstico antes de recibir este antibiótico.",
  },
  {
    id: "glaucoma-anticholinergic",
    conditionKeywords: ["glaucoma", "glaucoma de angulo cerrado"],
    conditionLabel: "Glaucoma de ángulo cerrado",
    drugNames: ["difenhidramina", "clorfeniramina", "hidroxizina"],
    severity: "MEDIUM",
    effect: "Los antihistamínicos con efecto anticolinérgico pueden elevar la presión ocular.",
    recommendation: "Comente su glaucoma antes de iniciar antihistamínicos de primera generación.",
  },
];

/** Normaliza el nombre de una condición para compararla con las palabras clave. */
export function normalizeConditionName(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
