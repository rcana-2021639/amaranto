#!/usr/bin/env node
/**
 * Auditoría de contraste WCAG sobre los tokens de `globals.css`.
 *
 * Se ejecuta sin navegador: convierte OKLCH → sRGB y comprueba cada pareja
 * texto/fondo y cada límite de control de la interfaz. Es una compuerta de
 * build, no una revisión manual: si alguien "afina" un color y rompe la
 * legibilidad de una alerta crítica, el proceso falla aquí y no en producción.
 *
 *   npm run audit:contrast
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const cssPath = resolve(here, "../src/app/globals.css");
const css = readFileSync(cssPath, "utf8");

/* ---------- Conversión de color ---------- */

function oklchToSrgb(L, C, H) {
  const h = (H * Math.PI) / 180;
  const a = C * Math.cos(h);
  const b = C * Math.sin(h);

  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;

  const l = l_ ** 3;
  const m = m_ ** 3;
  const s = s_ ** 3;

  const lin = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];

  return lin.map((v) => Math.min(1, Math.max(0, v)));
}

/** Luminancia relativa WCAG a partir de sRGB lineal (ya sin gamma). */
function relativeLuminance([r, g, b]) {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(c1, c2) {
  const l1 = relativeLuminance(c1);
  const l2 = relativeLuminance(c2);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

/* ---------- Extracción de tokens ---------- */

/** Devuelve los tokens declarados dentro del primer bloque cuyo selector coincida. */
function extractBlock(selectorPattern) {
  const re = new RegExp(`${selectorPattern}\\s*\\{([\\s\\S]*?)\\n\\}`, "m");
  const match = css.match(re);
  if (!match) throw new Error(`No se encontró el bloque de tema: ${selectorPattern}`);
  return match[1];
}

function parseTokens(block) {
  const tokens = {};
  const re = /(--[a-z0-9-]+)\s*:\s*oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*(?:\/\s*[\d.%]+\s*)?\)/gi;
  let m;
  while ((m = re.exec(block)) !== null) {
    tokens[m[1]] = oklchToSrgb(Number(m[2]), Number(m[3]), Number(m[4]));
  }
  return tokens;
}

const WHITE = [1, 1, 1];
const BLACK = [0, 0, 0];

/**
 * Cada entrada declara: [primer plano, fondo, ratio mínimo, motivo].
 * 4.5 = texto normal (AA). 3 = límite de componente de interfaz (WCAG 1.4.11)
 * y texto grande.
 */
function pairsFor(t) {
  return [
    ["--foreground", "--background", 4.5, "texto principal"],
    ["--ink-2", "--background", 4.5, "texto secundario"],
    ["--ink-3", "--background", 4.5, "texto terciario sobre fondo"],
    ["--ink-3", "--surface-2", 4.5, "texto terciario sobre superficie elevada"],
    ["--ink-3", "--surface-3", 4.5, "texto terciario sobre superficie hover"],
    ["--muted-foreground", "--surface", 4.5, "texto atenuado en tarjeta"],
    ["--primary-foreground", "--primary", 4.5, "etiqueta del botón principal"],
    [WHITE, "--triage-red", 4.5, "BOTÓN DE EMERGENCIA (rojo)"],
    [WHITE, "--critical", 4.5, "alerta crítica sólida"],
    [WHITE, "--stable-strong", 4.5, "botón de confirmación"],
    [WHITE, "--high-strong", 4.5, "botón de advertencia"],
    [BLACK, "--triage-yellow", 4.5, "chip de triage amarillo"],
    ["--amethyst-soft", "--background", 4.5, "acento de marca como texto"],
    ["--critical-soft", "--background", 4.5, "texto de alerta crítica"],
    ["--high-soft", "--background", 4.5, "texto de advertencia"],
    ["--medium-soft", "--background", 4.5, "texto preventivo"],
    ["--stable-soft", "--background", 4.5, "texto estable"],
    ["--orchid-soft", "--background", 4.5, "acento secundario como texto"],
    ["--indigo-soft", "--background", 4.5, "informativo como texto"],
    ["--border-strong", "--background", 3, "límite de control"],
    ["--input", "--surface", 3, "borde de campo de formulario"],
    ["--ring", "--background", 3, "anillo de foco"],
  ].map(([fg, bg, min, why]) => [
    Array.isArray(fg) ? fg : t[fg],
    Array.isArray(bg) ? bg : t[bg],
    min,
    why,
    typeof fg === "string" ? fg : "blanco/negro",
    typeof bg === "string" ? bg : "—",
  ]);
}

/* ---------- Ejecución ---------- */

const themes = {
  oscuro: parseTokens(extractBlock(":root,\\s*\\.dark")),
  claro: parseTokens(extractBlock("\\.light")),
};

let failures = 0;
const rows = [];

for (const [themeName, tokens] of Object.entries(themes)) {
  for (const [fg, bg, min, why, fgName, bgName] of pairsFor(tokens)) {
    if (!fg || !bg) {
      console.error(`  ! Token ausente en tema ${themeName}: ${fgName} / ${bgName}`);
      failures++;
      continue;
    }
    const ratio = contrast(fg, bg);
    const ok = ratio >= min;
    if (!ok) failures++;
    rows.push({
      tema: themeName,
      comprobación: why,
      ratio: `${ratio.toFixed(2)}:1`,
      mínimo: `${min}:1`,
      estado: ok ? "OK" : "FALLA",
    });
  }
}

console.table(rows);

if (failures > 0) {
  console.error(`\n✗ ${failures} pareja(s) por debajo del mínimo WCAG AA.\n`);
  process.exit(1);
}

console.log(`\n✓ ${rows.length} comprobaciones de contraste superadas (WCAG AA) en ambos temas.\n`);
