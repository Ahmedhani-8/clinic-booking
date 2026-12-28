import { ConnectionString } from 'mongodb-connection-string-url';

type Environment = Record<string, unknown>;

const isUrl = (value: string, protocols: string[]): boolean => {
  try {
    const url = new URL(value);
    return protocols.includes(url.protocol) && Boolean(url.hostname);
  } catch {
    return false;
  }
};

const isMongoUri = (value: string): boolean => {
  if (value.trim().length === 0) {
    return false;
  }

  try {
    const connectionString = new ConnectionString(value);
    return (
      ['mongodb:', 'mongodb+srv:'].includes(connectionString.protocol) &&
      connectionString.hosts.length > 0
    );
  } catch {
    return false;
  }
};

export function validateEnvironment(config: Environment): Environment {
  const issues: string[] = [];
  const databaseUrl = config.DATABASE_URL;
  const mongoUri = config.MONGODB_URI;
  const jwtSecret = config.JWT_SECRET;
  const port = config.PORT;

  if (
    typeof databaseUrl !== 'string' ||
    !isUrl(databaseUrl, ['postgres:', 'postgresql:'])
  ) {
    issues.push('DATABASE_URL must be a valid PostgreSQL URL');
  }

  if (typeof mongoUri !== 'string' || !isMongoUri(mongoUri)) {
    issues.push('MONGODB_URI must be a valid MongoDB URL');
  }

  if (typeof jwtSecret !== 'string' || jwtSecret.trim().length === 0) {
    issues.push('JWT_SECRET must not be empty');
  }

  if (
    typeof port !== 'string' ||
    !/^\d+$/.test(port) ||
    Number(port) < 1 ||
    Number(port) > 65535
  ) {
    issues.push('PORT must be an integer between 1 and 65535');
  }

  if (issues.length > 0) {
    throw new Error(`Environment validation failed: ${issues.join('; ')}`);
  }

  return {
    ...config,
    PORT: Number(port),
  };
}
