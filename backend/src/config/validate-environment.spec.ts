import { validateEnvironment } from './validate-environment.js';

const validEnvironment = {
  DATABASE_URL: 'postgresql://clinic:password@localhost:5432/clinic',
  MONGODB_URI: 'mongodb://clinic:password@localhost:27017/clinic',
  JWT_SECRET: 'test-secret',
  PORT: '3000',
};

describe('validateEnvironment', () => {
  it.each([
    [
      'single-host',
      'mongodb://fake-user:fake-pass@localhost:27017/clinic_booking',
    ],
    [
      'multi-host',
      'mongodb://fake-user:fake-pass@host1:27017,host2:27017,host3:27017/clinic_booking?ssl=true&replicaSet=rs0&authSource=admin',
    ],
    [
      'SRV',
      'mongodb+srv://fake-user:fake-pass@cluster.example.com/clinic_booking',
    ],
  ])('accepts %s MongoDB URIs', (_case, mongoUri) => {
    expect(
      validateEnvironment({ ...validEnvironment, MONGODB_URI: mongoUri }),
    ).toMatchObject({
      MONGODB_URI: mongoUri,
      PORT: 3000,
    });
  });

  it.each([
    ['empty', ''],
    ['wrong protocol', 'https://fake-user:fake-pass@localhost/clinic_booking'],
  ])('rejects %s MongoDB URIs', (_case, mongoUri) => {
    expect(() =>
      validateEnvironment({ ...validEnvironment, MONGODB_URI: mongoUri }),
    ).toThrow('MONGODB_URI must be a valid MongoDB URL');
  });

  it('reports invalid keys without including their values', () => {
    const invalidEnvironment = {
      ...validEnvironment,
      DATABASE_URL: 'postgresql://user:private-password',
      MONGODB_URI: 'https://user:private-mongo-password/clinic',
      JWT_SECRET: 'private-jwt-secret',
      PORT: '70000',
    };

    let message = '';
    try {
      validateEnvironment(invalidEnvironment);
    } catch (error) {
      message = (error as Error).message;
    }

    expect(message).toContain('DATABASE_URL must be a valid PostgreSQL URL');
    expect(message).toContain('MONGODB_URI must be a valid MongoDB URL');
    expect(message).toContain('PORT must be an integer between 1 and 65535');
    expect(message).not.toContain('private-password');
    expect(message).not.toContain('private-mongo-password');
    expect(message).not.toContain('private-jwt-secret');
  });

  it('defaults the clinic timezone and accepts valid IANA time zones', () => {
    expect(validateEnvironment(validEnvironment).CLINIC_TIMEZONE).toBe(
      'Asia/Hebron',
    );
    expect(
      validateEnvironment({
        ...validEnvironment,
        CLINIC_TIMEZONE: 'America/New_York',
      }).CLINIC_TIMEZONE,
    ).toBe('America/New_York');
  });

  it('rejects invalid clinic time zones without exposing the value', () => {
    expect(() =>
      validateEnvironment({
        ...validEnvironment,
        CLINIC_TIMEZONE: 'Secret/InvalidZone',
      }),
    ).toThrow('CLINIC_TIMEZONE must be a valid IANA time zone');
  });
});
