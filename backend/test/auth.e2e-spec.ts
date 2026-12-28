import {
  Controller,
  Get,
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test, TestingModule } from '@nestjs/testing';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { Argon2PasswordHasher } from '../src/auth/password-hasher/argon2-password-hasher.js';
import { AuthController } from '../src/auth/auth.controller.js';
import { AuthService } from '../src/auth/auth.service.js';
import { PASSWORD_HASHER, USERS_REPOSITORY } from '../src/auth/auth.tokens.js';
import { CurrentUser } from '../src/auth/decorators/current-user.decorator.js';
import { Roles } from '../src/auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../src/auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../src/auth/guards/roles.guard.js';
import { User, UserRole } from '../src/database/entities/user.entity.js';
import { DuplicateEmailError } from '../src/auth/auth.interfaces.js';
import type { UsersRepository } from '../src/auth/auth.interfaces.js';
import type { AuthenticatedUser, NewUser } from '../src/auth/auth.types.js';

const TEST_SECRET = 'e2e-test-jwt-secret-that-is-never-used-outside-tests';

class InMemoryUsersRepository implements UsersRepository {
  private readonly users: User[] = [];

  async findByEmail(email: string): Promise<User | null> {
    return this.users.find((user) => user.email === email) ?? null;
  }

  async findById(id: number): Promise<User | null> {
    return this.users.find((user) => user.id === id) ?? null;
  }

  async create(input: NewUser): Promise<User> {
    if (await this.findByEmail(input.email)) {
      throw new DuplicateEmailError();
    }

    const user = Object.assign(new User(), {
      id: this.users.length + 1,
      ...input,
    });
    this.users.push(user);
    return user;
  }
}

@Controller('test-admin')
class TestAdminController {
  @Get()
  @Roles(UserRole.ADMIN)
  get(@CurrentUser() user: AuthenticatedUser): AuthenticatedUser {
    return user;
  }
}

describe('Authentication API (e2e)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    const usersRepository = new InMemoryUsersRepository();
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [
        JwtModule.register({
          secret: TEST_SECRET,
          signOptions: { algorithm: 'HS256', expiresIn: '1h' },
        }),
        ThrottlerModule.forRoot([{ name: 'default', limit: 100, ttl: 60_000 }]),
      ],
      controllers: [AuthController, TestAdminController],
      providers: [
        AuthService,
        JwtAuthGuard,
        RolesGuard,
        { provide: PASSWORD_HASHER, useClass: Argon2PasswordHasher },
        { provide: USERS_REPOSITORY, useValue: usersRepository },
        { provide: APP_GUARD, useExisting: JwtAuthGuard },
        { provide: APP_GUARD, useExisting: RolesGuard },
        { provide: APP_GUARD, useClass: ThrottlerGuard },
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

  it('registers a USER and does not return the password hash', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({
        name: 'Patient',
        email: 'PATIENT@example.com',
        password: 'password-123',
      })
      .expect(201);

    expect(response.body).toEqual({
      id: 1,
      name: 'Patient',
      email: 'patient@example.com',
      role: 'USER',
    });
    expect(response.body).not.toHaveProperty('passwordHash');
  });

  it('returns 409 for a duplicate email', async () => {
    const registration = {
      name: 'Patient',
      email: 'patient@example.com',
      password: 'password-123',
    };

    await request(app.getHttpServer())
      .post('/api/auth/register')
      .send(registration)
      .expect(201);
    await request(app.getHttpServer())
      .post('/api/auth/register')
      .send(registration)
      .expect(409);
  });

  it('rejects role assignment in the registration body', async () => {
    await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({
        name: 'Patient',
        email: 'patient@example.com',
        password: 'password-123',
        role: 'ADMIN',
      })
      .expect(400);
  });

  it('logs in and returns the current user without a password hash', async () => {
    await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({
        name: 'Patient',
        email: 'patient@example.com',
        password: 'password-123',
      })
      .expect(201);

    const login = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: 'PATIENT@example.com', password: 'password-123' })
      .expect(200);

    expect(login.body.accessToken).toEqual(expect.any(String));
    expect(login.body.user).not.toHaveProperty('passwordHash');
    await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${login.body.accessToken}`)
      .expect(200)
      .expect(login.body.user);
  });

  it('returns the same generic 401 for unknown email and wrong password', async () => {
    await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({
        name: 'Patient',
        email: 'patient@example.com',
        password: 'password-123',
      })
      .expect(201);

    const wrongPassword = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: 'patient@example.com', password: 'incorrect-123' })
      .expect(401);
    const unknownEmail = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: 'missing@example.com', password: 'incorrect-123' })
      .expect(401);

    expect(unknownEmail.body.message).toBe(wrongPassword.body.message);
  });

  it('rejects /me without a token', async () => {
    await request(app.getHttpServer()).get('/api/auth/me').expect(401);
  });

  it('returns 403 when a USER calls an ADMIN route', async () => {
    await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({
        name: 'Patient',
        email: 'patient@example.com',
        password: 'password-123',
      })
      .expect(201);
    const login = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: 'patient@example.com', password: 'password-123' })
      .expect(200);

    await request(app.getHttpServer())
      .get('/api/test-admin')
      .set('Authorization', `Bearer ${login.body.accessToken}`)
      .expect(403);
  });

  afterEach(async () => {
    await app.close();
  });
});
