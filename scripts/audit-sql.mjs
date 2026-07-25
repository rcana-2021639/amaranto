#!/usr/bin/env node
/**
 * Compuerta contra SQL crudo.
 *
 * Prisma protege de la inyección SQL siempre que no se usen las variantes
 * `Unsafe`, que aceptan una cadena ya construida. Este script recorre el
 * código fuente y falla el build si aparece alguna, o si se usan `$queryRaw`
 * y `$executeRaw` sin plantilla etiquetada.
 *
 * La política se aplica sola: no depende de que alguien la recuerde en una
 * revisión de código.
 *
 *   npm run audit:sql
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { dirname } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const searchRoots = ["src", "prisma"].map((dir) => join(root, dir));
const IGNORED = new Set(["node_modules", ".next", "generated", "dist", "build"]);

const FORBIDDEN = [
  {
    pattern: /\$queryRawUnsafe\s*\(/,
    reason: "$queryRawUnsafe acepta una cadena ya construida: es exactamente el vector de inyección.",
  },
  {
    pattern: /\$executeRawUnsafe\s*\(/,
    reason: "$executeRawUnsafe acepta una cadena ya construida: es exactamente el vector de inyección.",
  },
  {
    // Se permite $queryRaw`...` (plantilla etiquetada, parametrizada).
    // Se prohíbe $queryRaw(...) con paréntesis, que no lo es.
    pattern: /\$(queryRaw|executeRaw)\s*\(/,
    reason:
      "Use la forma con plantilla etiquetada: $queryRaw`SELECT ... ${valor}`. Con paréntesis no se parametriza.",
  },
];

function* walk(dir) {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return;
  }
  for (const entry of entries) {
    if (IGNORED.has(entry)) continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      yield* walk(full);
    } else if (/\.(ts|tsx|mts|mjs|js)$/.test(entry)) {
      yield full;
    }
  }
}

const violations = [];

for (const searchRoot of searchRoots) {
  for (const file of walk(searchRoot)) {
    const contents = readFileSync(file, "utf8");
    const lines = contents.split(/\r?\n/);
    lines.forEach((line, index) => {
      // Comentarios y documentación no cuentan.
      const trimmed = line.trim();
      if (trimmed.startsWith("*") || trimmed.startsWith("//") || trimmed.startsWith("/*")) return;
      for (const rule of FORBIDDEN) {
        if (rule.pattern.test(line)) {
          violations.push({
            file: relative(root, file),
            line: index + 1,
            code: trimmed.slice(0, 100),
            reason: rule.reason,
          });
          break;
        }
      }
    });
  }
}

if (violations.length > 0) {
  console.error("\n✗ SQL crudo detectado:\n");
  for (const violation of violations) {
    console.error(`  ${violation.file}:${violation.line}`);
    console.error(`    ${violation.code}`);
    console.error(`    → ${violation.reason}\n`);
  }
  process.exit(1);
}

console.log("✓ Sin SQL crudo. Todas las consultas pasan por el constructor parametrizado de Prisma.");
