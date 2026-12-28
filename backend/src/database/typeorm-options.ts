import { DataSource } from 'typeorm';
import type { DataSourceOptions } from 'typeorm';
import { DATABASE_ENTITIES } from './entities.js';

const STARTUP_RETRY_ATTEMPTS = 3;
const STARTUP_RETRY_DELAY_MS = 1_000;

export function createRuntimeTypeOrmOptions(databaseUrl: string) {
  return {
    type: 'postgres' as const,
    url: databaseUrl,
    entities: DATABASE_ENTITIES,
    synchronize: false,
    migrationsRun: false,
    retryAttempts: 1,
    retryDelay: 0,
    verboseRetryLog: false,
  };
}

export async function initializePostgresDataSource(
  options?: DataSourceOptions,
): Promise<DataSource> {
  if (!options) {
    throw new Error('PostgreSQL configuration is missing');
  }

  for (let attempt = 1; attempt <= STARTUP_RETRY_ATTEMPTS; attempt += 1) {
    try {
      return await new DataSource(options).initialize();
    } catch {
      if (attempt < STARTUP_RETRY_ATTEMPTS) {
        await new Promise((resolve) =>
          setTimeout(resolve, STARTUP_RETRY_DELAY_MS),
        );
      }
    }
  }

  throw new Error(
    `PostgreSQL connection failed during startup after ${STARTUP_RETRY_ATTEMPTS} attempts`,
  );
}
