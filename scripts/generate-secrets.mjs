#!/usr/bin/env node
/**
 * Genera los secretos criptográficos que exige `src/env.ts`.
 *
 *   npm run generate:secrets
 *
 * Los valores se imprimen en pantalla, nunca se escriben en disco: así no
 * acaban en un archivo que alguien versiona por accidente.
 */
import { randomBytes } from "node:crypto";

const secrets = {
  PHI_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
  AUDIT_HASH_SALT: randomBytes(32).toString("hex"),
  AUTH_SECRET: randomBytes(32).toString("base64"),
};

console.log("\nCopie estas líneas en su .env.local (y en las variables de entorno de Vercel):\n");
for (const [key, value] of Object.entries(secrets)) {
  console.log(`${key}="${value}"`);
}
console.log(
  "\nGuarde PHI_ENCRYPTION_KEY en un gestor de contraseñas. Si se pierde,\n" +
    "los datos clínicos cifrados con ella no se pueden recuperar.\n",
);
