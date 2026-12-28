import {
  ConflictException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { UserRole } from '../database/entities/user.entity.js';
import { DuplicateEmailError } from './auth.interfaces.js';
import type { PasswordHasher, UsersRepository } from './auth.interfaces.js';
import { PASSWORD_HASHER, USERS_REPOSITORY } from './auth.tokens.js';
import { toAuthenticatedUser } from './auth.types.js';
import type { AuthenticatedUser, NewUser } from './auth.types.js';

const DUMMY_PASSWORD_HASH =
  '$argon2id$v=19$m=65536,t=3,p=4$JG1+khDFzOePzOlaSYafLg$OS6+dqDiKEJqwVdHaiazfFfuXUNq5ZSWk7fW0FPrZtY';
const INVALID_CREDENTIALS_MESSAGE = 'Invalid email or password';

@Injectable()
export class AuthService {
  constructor(
    @Inject(PASSWORD_HASHER)
    private readonly passwordHasher: PasswordHasher,
    @Inject(USERS_REPOSITORY)
    private readonly usersRepository: UsersRepository,
    private readonly jwtService: JwtService,
  ) {}

  async register(input: {
    name: string;
    email: string;
    password: string;
  }): Promise<AuthenticatedUser> {
    const email = input.email.trim().toLowerCase();
    if (await this.usersRepository.findByEmail(email)) {
      throw new ConflictException('Email already exists');
    }

    const user: NewUser = {
      name: input.name.trim(),
      email,
      passwordHash: await this.passwordHasher.hash(input.password),
      role: UserRole.USER,
    };

    try {
      return toAuthenticatedUser(await this.usersRepository.create(user));
    } catch (error) {
      if (error instanceof DuplicateEmailError) {
        throw new ConflictException('Email already exists');
      }
      throw error;
    }
  }

  async login(
    emailInput: string,
    password: string,
  ): Promise<{
    accessToken: string;
    user: AuthenticatedUser;
  }> {
    const user = await this.usersRepository.findByEmail(
      emailInput.trim().toLowerCase(),
    );
    const hash = user?.passwordHash ?? DUMMY_PASSWORD_HASH;
    const passwordMatches = await this.passwordHasher.verify(hash, password);

    if (!user || !passwordMatches) {
      throw new UnauthorizedException(INVALID_CREDENTIALS_MESSAGE);
    }

    const accessToken = await this.jwtService.signAsync(
      { sub: user.id },
      { algorithm: 'HS256', expiresIn: '1h' },
    );

    return { accessToken, user: toAuthenticatedUser(user) };
  }
}
