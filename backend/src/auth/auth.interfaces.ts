import type { User } from '../database/entities/user.entity.js';
import type { NewUser } from './auth.types.js';

export interface PasswordHasher {
  hash(password: string): Promise<string>;
  verify(hash: string, password: string): Promise<boolean>;
}

export interface UsersRepository {
  findByEmail(email: string): Promise<User | null>;
  findById(id: number): Promise<User | null>;
  create(user: NewUser): Promise<User>;
}

export class DuplicateEmailError extends Error {
  constructor() {
    super('Email already exists');
    this.name = 'DuplicateEmailError';
  }
}
