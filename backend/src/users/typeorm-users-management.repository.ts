import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { paginatedResult } from '../common/pagination.js';
import { User } from '../database/entities/user.entity.js';
import type {
  CreateManagedUserInput,
  UpdateManagedUserInput,
  UsersManagementRepository,
} from './users.interfaces.js';
import type { UserSortField, UsersQueryDto } from './dto/users-query.dto.js';

const USER_SORT_COLUMNS: Record<UserSortField, string> = {
  id: 'user.id',
  name: 'user.name',
  email: 'user.email',
  role: 'user.role',
} as const;

@Injectable()
export class TypeOrmUsersManagementRepository implements UsersManagementRepository {
  constructor(
    @InjectRepository(User)
    private readonly users: Repository<User>,
  ) {}

  async findAll(query: UsersQueryDto) {
    const builder = this.users.createQueryBuilder('user');
    if (query.search) {
      builder.andWhere(
        '(user.name ILIKE :search OR user.email ILIKE :search)',
        { search: `%${query.search}%` },
      );
    }
    if (query.role) {
      builder.andWhere('user.role = :role', { role: query.role });
    }

    const [data, total] = await builder
      .orderBy(USER_SORT_COLUMNS[query.sortBy], query.sortOrder)
      .skip((query.page - 1) * query.limit)
      .take(query.limit)
      .getManyAndCount();

    return paginatedResult(query, data, total);
  }

  findById(id: number): Promise<User | null> {
    return this.users.findOne({ where: { id } });
  }

  create(input: CreateManagedUserInput): Promise<User> {
    return this.users.save(this.users.create(input));
  }

  async update(
    id: number,
    input: UpdateManagedUserInput,
  ): Promise<User | null> {
    const user = await this.users.findOne({ where: { id } });
    if (!user) {
      return null;
    }
    return this.users.save(this.users.merge(user, input));
  }

  async delete(id: number): Promise<boolean> {
    const result = await this.users.delete(id);
    return (result.affected ?? 0) > 0;
  }
}
