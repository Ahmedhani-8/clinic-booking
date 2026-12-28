export const POSTGRES_ERROR_CODES = {
  UNIQUE_VIOLATION: '23505',
  FOREIGN_KEY_VIOLATION: '23503',
  RESTRICT_VIOLATION: '23001',
  EXCLUSION_VIOLATION: '23P01',
  CHECK_VIOLATION: '23514',
} as const;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const getStringProperty = (
  value: unknown,
  property: string,
): string | undefined => {
  if (!isRecord(value)) {
    return undefined;
  }
  const result = value[property];
  return typeof result === 'string' ? result : undefined;
};

export const getPostgresErrorCode = (error: unknown): string | undefined =>
  getStringProperty(isRecord(error) ? error.driverError : undefined, 'code') ??
  getStringProperty(error, 'code');

export const getPostgresErrorConstraint = (
  error: unknown,
): string | undefined =>
  getStringProperty(
    isRecord(error) ? error.driverError : undefined,
    'constraint',
  ) ?? getStringProperty(error, 'constraint');
