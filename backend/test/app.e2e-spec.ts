import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getConnectionToken } from '@nestjs/mongoose';
import { DataSource } from 'typeorm';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppController } from './../src/app.controller.js';
import { AppService } from './../src/app.service.js';
import { HealthController } from './../src/health/health.controller.js';
import { HealthService } from './../src/health/health.service.js';

describe('API (e2e)', () => {
  let app: INestApplication<App>;
  let postgresQuery: ReturnType<typeof vi.fn>;
  let postgresInitialize: ReturnType<typeof vi.fn>;
  let mongoPing: ReturnType<typeof vi.fn>;
  let postgresInitialized: boolean;

  beforeEach(async () => {
    postgresInitialized = false;
    postgresQuery = vi.fn().mockResolvedValue([{ '?column?': 1 }]);
    postgresInitialize = vi.fn(async () => {
      postgresInitialized = true;
    });
    mongoPing = vi.fn().mockResolvedValue({ ok: 1 });
    const mongoConnection = {
      db: {
        admin: () => ({ ping: mongoPing }),
      },
    };

    const moduleFixture: TestingModule = await Test.createTestingModule({
      controllers: [AppController, HealthController],
      providers: [
        AppService,
        HealthService,
        {
          provide: DataSource,
          useValue: {
            get isInitialized() {
              return postgresInitialized;
            },
            initialize: postgresInitialize,
            query: postgresQuery,
          },
        },
        { provide: getConnectionToken(), useValue: mongoConnection },
      ],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
  });

  it('keeps the sample root route under the global API prefix', () => {
    return request(app.getHttpServer())
      .get('/api')
      .expect(200)
      .expect('Hello World!');
  });

  it('returns 200 when both databases respond', () => {
    return request(app.getHttpServer())
      .get('/api/health')
      .expect(200)
      .expect({
        status: 'ok',
        databases: { postgres: 'up', mongodb: 'up' },
      });
  });

  it('returns a safe 503 response when PostgreSQL is unavailable', async () => {
    postgresQuery.mockRejectedValue(new Error('private database details'));

    const response = await request(app.getHttpServer())
      .get('/api/health')
      .expect(503);

    expect(response.body).toEqual({
      status: 'error',
      databases: { postgres: 'down', mongodb: 'up' },
    });
    expect(JSON.stringify(response.body)).not.toContain('private');
  });

  it('returns a safe 503 response when MongoDB is unavailable', async () => {
    mongoPing.mockRejectedValue(new Error('private MongoDB details'));

    const response = await request(app.getHttpServer())
      .get('/api/health')
      .expect(503);

    expect(response.body).toEqual({
      status: 'error',
      databases: { postgres: 'up', mongodb: 'down' },
    });
    expect(JSON.stringify(response.body)).not.toContain('private');
  });

  afterEach(async () => {
    await app.close();
  });
});
