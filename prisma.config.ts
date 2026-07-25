import { defineConfig } from "prisma/config";

/**
 * Configuración de Prisma 7.
 *
 * Desde la versión 7 la URL de conexión ya no vive en `schema.prisma`: las
 * migraciones la leen de aquí y el cliente en tiempo de ejecución la recibe a
 * través de un adaptador de driver (ver `src/lib/db.ts`). El resultado es que
 * la cadena de conexión nunca queda escrita en un archivo versionado.
 */
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    url: process.env.DATABASE_URL ?? "",
  },
});
