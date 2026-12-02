import { EntityManager, QueryFailedError } from 'typeorm';

/** Retry only after the failed transaction has rolled back and released its locks. */
export async function transactionWithDeadlockRetry<T>(
  manager: EntityManager,
  work: (transactionManager: EntityManager) => Promise<T>,
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await manager.transaction(work);
    } catch (error) {
      const code =
        error instanceof QueryFailedError
          ? (error.driverError as { code?: string }).code
          : undefined;
      if (code !== '40P01' || attempt >= 3) throw error;
      await new Promise<void>((resolve) => setTimeout(resolve, 25 * attempt));
    }
  }
}
