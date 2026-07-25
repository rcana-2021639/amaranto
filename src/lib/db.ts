import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { serverEnv } from "@/env";

/**
 * Cliente de base de datos.
 *
 * Sobre inyección SQL: Prisma compila cada operación a una consulta
 * parametrizada. No hay concatenación de cadenas en ningún punto, así que el
 * vector clásico no existe. Las dos vías por las que *sí* podría reaparecer
 * son `$queryRawUnsafe` y `$executeRawUnsafe`; ambas están prohibidas en el
 * repositorio y `npm run audit:sql` falla el build si alguien las introduce.
 *
 * En desarrollo se reutiliza la instancia entre recargas en caliente para no
 * agotar el pool de conexiones.
 */

function createPrismaClient() {
  const adapter = new PrismaPg({ connectionString: serverEnv().DATABASE_URL });

  return new PrismaClient({
    adapter,
    log:
      process.env.NODE_ENV === "development"
        ? [{ emit: "event", level: "warn" }, { emit: "event", level: "error" }]
        : [{ emit: "event", level: "error" }],
  });
}

const globalForPrisma = globalThis as unknown as {
  prisma: ReturnType<typeof createPrismaClient> | undefined;
};

export const db = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = db;
}
