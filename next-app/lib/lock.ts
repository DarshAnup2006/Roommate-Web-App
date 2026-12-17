import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

/**
 * Runs `work` in a database transaction while holding a lock on `key`, so two
 * requests with the same key run one after the other. The lock is released
 * automatically when the transaction ends.
 */
export function withLock<T>(key: string, work: (tx: Prisma.TransactionClient) => Promise<T>) {
  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
      return work(tx);
    },
    { maxWait: 10_000, timeout: 10_000 },
  );
}
