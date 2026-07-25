/**
 * Comprobación rápida del catálogo farmacológico.
 * No sustituye a las pruebas, pero verifica que la normalización y la
 * búsqueda difusa hacen lo que decimos que hacen.
 *
 *   npx tsx scripts/smoke-catalog.mts
 */
import {
  findDrugFamilies,
  normalizeDrugName,
  normalizeConditionName,
} from "../src/lib/medical/drug-catalog.js";

const cases: Array<[string, string]> = [
  ["AMOXICILINA 500 mg cáps.", "amoxicilina"],
  ["Ibuprofeno 400mg tabletas", "ibuprofeno"],
  ["  Levetiracetam  ", "levetiracetam"],
  ["Insulina de Acción Rápida", "insulina de accion rapida"],
];

let failed = 0;

for (const [input, expected] of cases) {
  const got = normalizeDrugName(input);
  const ok = got === expected;
  if (!ok) failed++;
  console.log(`${ok ? "OK  " : "FALLA"} normalize("${input}") -> "${got}" (esperado "${expected}")`);
}

const familyCases: Array<[string, string]> = [
  ["Amoxicilina", "penicillins"],
  ["amoxilina", "penicillins"], // errata de OCR
  ["Cefalexina", "cephalosporins"],
  ["tramadol", "opioids"],
  ["levetiracetam", "anticonvulsants"],
  ["Warfarina", "anticoagulants"],
];

for (const [drug, expectedFamily] of familyCases) {
  const families = findDrugFamilies(drug).map((m) => m.family.id);
  const ok = families.includes(expectedFamily);
  if (!ok) failed++;
  console.log(
    `${ok ? "OK  " : "FALLA"} findDrugFamilies("${drug}") -> [${families.join(", ")}] (esperaba ${expectedFamily})`,
  );
}

const unknown = findDrugFamilies("xyzquilina");
const unknownOk = unknown.length === 0;
if (!unknownOk) failed++;
console.log(`${unknownOk ? "OK  " : "FALLA"} un fármaco desconocido devuelve lista vacía`);

const condOk = normalizeConditionName("Diabetes Mellitus tipo 1") === "diabetes mellitus tipo 1";
if (!condOk) failed++;
console.log(`${condOk ? "OK  " : "FALLA"} normalizeConditionName`);

if (failed > 0) {
  console.error(`\n${failed} comprobación(es) fallida(s).`);
  process.exit(1);
}
console.log("\nCatálogo verificado.");
