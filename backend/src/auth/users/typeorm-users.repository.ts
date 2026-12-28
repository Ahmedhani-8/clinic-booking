import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../../database/entities/user.entity.js';
import { DuplicateEmailError } from '../auth.interfaces.js';
import type { UsersRepository } from '../auth.interfaces.js';
import type { NewUser } from '../auth.types.js';

const EMAIL_UNIQUE_CONSTRAINT = 'UQ_97672ac88f789774dd47f7c8be3';

const getDriverError = (
  error: unknown,
): { code?: unknown; constraint?: unknown } | undefined => {
  if (
    typeof error !== 'object' ||
    error === null ||
    !('driverError' in error)
  ) {
    return undefined;
  }

  const driverError = error.driverError;
  return typeof driverError === 'object' && driverError !== null
    ? driverError
    : undefined;
};

@Injectable()
export class TypeOrmUsersRepository implements UsersRepository {
  constructor(
    @InjectRepository(User)
    private readonly users: Repository<User>,
  ) {}

  findByEmail(email: string): Promise<User | null> {
    return this.users
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('user.email = :email', { email })
      .getOne();
  }

  findById(id: number): Promise<User | null> {
    return this.users.findOne({ where: { id } });
  }

  async create(user: NewUser): Promise<User> {
    try {
      return await this.users.save(this.users.create(user));
    } catch (error) {
      const driverError = getDriverError(error);
      if (
        driverError?.code === '23505' &&
        driverError.constraint === EMAIL_UNIQUE_CONSTRAINT
      ) {
        throw new DuplicateEmailError();
      }
      throw error;
    }
  }
}
