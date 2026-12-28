import type { PaginatedResult } from '../common/pagination.js';
import type { User } from '../database/entities/user.entity.js';
import type { UsersQueryDto } from './dto/users-query.dto.js';

export type CreateManagedUserInput = Pick<
  User,
  'name' | 'email' | 'passwordHash' | 'role'
>;
export type UpdateManagedUserInput = Partial<
  Pick<User, 'name' | 'email' | 'role'>
>;

export interface UsersManagementRepository {
  findAll(query: UsersQueryDto): Promise<PaginatedResult<User>>;
  findById(id: number): Promise<User | null>;
  create(input: CreateManagedUserInput): Promise<User>;
  update(id: number, input: UpdateManagedUserInput): Promise<User | null>;
  delete(id: number): Promise<boolean>;
}
