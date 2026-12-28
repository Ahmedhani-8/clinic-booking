import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { PaginatedResult } from '../common/pagination.js';
import type { PasswordHasher } from '../auth/auth.interfaces.js';
import { PASSWORD_HASHER } from '../auth/auth.tokens.js';
import { User, UserRole } from '../database/entities/user.entity.js';
import type { CreateUserDto } from './dto/create-user.dto.js';
import type { UpdateUserDto } from './dto/update-user.dto.js';
import type { UsersQueryDto } from './dto/users-query.dto.js';
import type { UsersManagementRepository } from './users.interfaces.js';
import type { UpdateManagedUserInput } from './users.interfaces.js';
import { USERS_MANAGEMENT_REPOSITORY } from './users.tokens.js';

export type UserResponse = Pick<User, 'id' | 'name' | 'email' | 'role'>;

const toUserResponse = (user: User): UserResponse => ({
  id: user.id,
  name: user.name,
  email: user.email,
  role: user.role,
});

@Injectable()
export class UsersService {
  constructor(
    @Inject(USERS_MANAGEMENT_REPOSITORY)
    private readonly usersRepository: UsersManagementRepository,
    @Inject(PASSWORD_HASHER)
    private readonly passwordHasher: PasswordHasher,
  ) {}

  async findAll(query: UsersQueryDto): Promise<PaginatedResult<UserResponse>> {
    const result = await this.usersRepository.findAll(query);
    return { ...result, data: result.data.map(toUserResponse) };
  }

  async findById(id: number): Promise<UserResponse> {
    const user = await this.usersRepository.findById(id);
    if (!user) {
      throw new NotFoundException('User not found');
    }
    return toUserResponse(user);
  }

  async create(input: CreateUserDto): Promise<UserResponse> {
    const user = await this.usersRepository.create({
      name: input.name.trim(),
      email: input.email.trim().toLowerCase(),
      passwordHash: await this.passwordHasher.hash(input.password),
      role: input.role,
    });
    return toUserResponse(user);
  }

  async update(
    id: number,
    actorId: number,
    input: UpdateUserDto,
  ): Promise<UserResponse> {
    const existing = await this.usersRepository.findById(id);
    if (!existing) {
      throw new NotFoundException('User not found');
    }
    if (existing.role === UserRole.STAFF) {
      throw new ConflictException(
        'STAFF accounts must be managed through /doctors',
      );
    }
    if (
      id === actorId &&
      existing.role === UserRole.ADMIN &&
      input.role !== undefined &&
      input.role !== UserRole.ADMIN
    ) {
      throw new ConflictException('An admin cannot demote their own account');
    }

    const update: UpdateManagedUserInput = {};
    if (input.name !== undefined) {
      update.name = input.name.trim();
    }
    if (input.email !== undefined) {
      update.email = input.email.trim().toLowerCase();
    }
    if (input.role !== undefined) {
      update.role = input.role;
    }
    const user = await this.usersRepository.update(id, update);
    if (!user) {
      throw new NotFoundException('User not found');
    }
    return toUserResponse(user);
  }

  async delete(id: number, actorId: number): Promise<void> {
    const existing = await this.usersRepository.findById(id);
    if (!existing) {
      throw new NotFoundException('User not found');
    }
    if (id === actorId && existing.role === UserRole.ADMIN) {
      throw new ConflictException('An admin cannot delete their own account');
    }
    if (existing.role === UserRole.STAFF) {
      throw new ConflictException(
        'STAFF accounts must be managed through /doctors',
      );
    }
    if (!(await this.usersRepository.delete(id))) {
      throw new NotFoundException('User not found');
    }
  }
}
