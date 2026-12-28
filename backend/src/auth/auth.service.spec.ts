import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { User, UserRole } from '../database/entities/user.entity.js';
import {
  DuplicateEmailError,
  PasswordHasher,
  UsersRepository,
} from './auth.interfaces.js';
import { AuthService } from './auth.service.js';
import { PASSWORD_HASHER, USERS_REPOSITORY } from './auth.tokens.js';
import type { NewUser } from './auth.types.js';

class FakeUsersRepository implements UsersRepository {
  readonly users: User[] = [];
  duplicateOnCreate = false;

  async findByEmail(email: string): Promise<User | null> {
    return this.users.find((user) => user.email === email) ?? null;
  }

  async findById(id: number): Promise<User | null> {
    return this.users.find((user) => user.id === id) ?? null;
  }

  async create(input: NewUser): Promise<User> {
    if (
      this.duplicateOnCreate ||
      this.users.some((user) => user.email === input.email)
    ) {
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

class FakePasswordHasher implements PasswordHasher {
  readonly verified: Array<{ hash: string; password: string }> = [];

  async hash(password: string): Promise<string> {
    return `fake-hash:${password}`;
  }

  async verify(hash: string, password: string): Promise<boolean> {
    this.verified.push({ hash, password });
    return hash === `fake-hash:${password}`;
  }
}

describe('AuthService', () => {
  let service: AuthService;
  let usersRepository: FakeUsersRepository;
  let passwordHasher: FakePasswordHasher;
  let jwtService: { signAsync: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    usersRepository = new FakeUsersRepository();
    passwordHasher = new FakePasswordHasher();
    jwtService = { signAsync: vi.fn().mockResolvedValue('signed-token') };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: USERS_REPOSITORY, useValue: usersRepository },
        { provide: PASSWORD_HASHER, useValue: passwordHasher },
        { provide: JwtService, useValue: jwtService },
      ],
    }).compile();

    service = module.get(AuthService);
  });

  it('creates USER accounts with normalized emails and returns no hash', async () => {
    const user = await service.register({
      name: ' Patient ',
      email: ' Patient@Example.com ',
      password: 'password-123',
    });

    expect(user).toEqual({
      id: 1,
      name: 'Patient',
      email: 'patient@example.com',
      role: UserRole.USER,
    });
    expect(usersRepository.users[0].role).toBe(UserRole.USER);
    expect(user).not.toHaveProperty('passwordHash');
  });

  it('rejects duplicate email and translates a database uniqueness race', async () => {
    await service.register({
      name: 'Patient',
      email: 'patient@example.com',
      password: 'password-123',
    });
    await expect(
      service.register({
        name: 'Patient',
        email: 'PATIENT@example.com',
        password: 'password-456',
      }),
    ).rejects.toBeInstanceOf(ConflictException);

    usersRepository.duplicateOnCreate = true;
    await expect(
      service.register({
        name: 'Other Patient',
        email: 'other@example.com',
        password: 'password-789',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('signs an HS256 token and returns a sanitized user on login', async () => {
    await service.register({
      name: 'Patient',
      email: 'patient@example.com',
      password: 'password-123',
    });

    const result = await service.login('PATIENT@example.com', 'password-123');

    expect(result).toEqual({
      accessToken: 'signed-token',
      user: {
        id: 1,
        name: 'Patient',
        email: 'patient@example.com',
        role: UserRole.USER,
      },
    });
    expect(jwtService.signAsync).toHaveBeenCalledWith(
      { sub: 1 },
      { algorithm: 'HS256', expiresIn: '1h' },
    );
    expect(result.user).not.toHaveProperty('passwordHash');
  });

  it('uses a dummy hash for unknown users and gives both failures the same 401', async () => {
    await service.register({
      name: 'Patient',
      email: 'patient@example.com',
      password: 'password-123',
    });

    const unknownEmailError = await service
      .login('missing@example.com', 'password-123')
      .catch((error: unknown) => error);
    const wrongPasswordError = await service
      .login('patient@example.com', 'incorrect-123')
      .catch((error: unknown) => error);

    expect(unknownEmailError).toBeInstanceOf(UnauthorizedException);
    expect((unknownEmailError as UnauthorizedException).message).toBe(
      (wrongPasswordError as UnauthorizedException).message,
    );
    expect(passwordHasher.verified[0].hash).toMatch(/^\$argon2id\$/);
  });
});
