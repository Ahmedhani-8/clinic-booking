import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { PasswordHasher } from '../auth/auth.interfaces.js';
import { PASSWORD_HASHER } from '../auth/auth.tokens.js';
import { User, UserRole } from '../database/entities/user.entity.js';
import { CreateUserDto } from './dto/create-user.dto.js';
import { UsersQueryDto } from './dto/users-query.dto.js';
import type { UsersManagementRepository } from './users.interfaces.js';
import { USERS_MANAGEMENT_REPOSITORY } from './users.tokens.js';
import { UsersService } from './users.service.js';

class FakeUsersRepository implements UsersManagementRepository {
  readonly users: User[] = [
    Object.assign(new User(), {
      id: 1,
      name: 'Admin',
      email: 'admin@example.test',
      passwordHash: 'secret-hash',
      role: UserRole.ADMIN,
    }),
  ];

  async findAll(query: UsersQueryDto) {
    return {
      data: this.users,
      meta: {
        page: query.page,
        limit: query.limit,
        total: this.users.length,
        totalPages: 1,
      },
    };
  }

  async findById(id: number) {
    return this.users.find((user) => user.id === id) ?? null;
  }

  async create(input: Parameters<UsersManagementRepository['create']>[0]) {
    const user = Object.assign(new User(), {
      id: this.users.length + 1,
      ...input,
    });
    this.users.push(user);
    return user;
  }

  async update(
    id: number,
    input: Parameters<UsersManagementRepository['update']>[1],
  ) {
    const user = await this.findById(id);
    if (!user) {
      return null;
    }
    Object.assign(user, input);
    return user;
  }

  async delete(id: number) {
    const index = this.users.findIndex((user) => user.id === id);
    if (index < 0) {
      return false;
    }
    this.users.splice(index, 1);
    return true;
  }
}

describe('UsersService', () => {
  let service: UsersService;
  let repository: FakeUsersRepository;

  beforeEach(async () => {
    repository = new FakeUsersRepository();
    const passwordHasher: PasswordHasher = {
      hash: vi.fn().mockResolvedValue('hashed-password'),
      verify: vi.fn(),
    };
    const module = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: USERS_MANAGEMENT_REPOSITORY, useValue: repository },
        { provide: PASSWORD_HASHER, useValue: passwordHasher },
      ],
    }).compile();
    service = module.get(UsersService);
  });

  it('creates users with normalized email and never returns hashes', async () => {
    const input = Object.assign(new CreateUserDto(), {
      name: ' Patient ',
      email: ' PATIENT@EXAMPLE.TEST ',
      password: 'password-123',
      role: UserRole.USER,
    });
    const user = await service.create(input);
    expect(user).toEqual({
      id: 2,
      name: 'Patient',
      email: 'patient@example.test',
      role: UserRole.USER,
    });
    expect(user).not.toHaveProperty('passwordHash');
    expect(
      (await service.findAll(new UsersQueryDto())).data[0],
    ).not.toHaveProperty('passwordHash');
  });

  it('prevents admins from demoting or deleting themselves', async () => {
    await expect(
      service.update(1, 1, { role: UserRole.USER }),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(service.delete(1, 1)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('does not manage STAFF accounts and returns not found for missing users', async () => {
    repository.users.push(
      Object.assign(new User(), {
        id: 2,
        name: 'Doctor',
        email: 'doctor@example.test',
        passwordHash: 'hash',
        role: UserRole.STAFF,
      }),
    );
    await expect(service.delete(2, 1)).rejects.toBeInstanceOf(
      ConflictException,
    );
    await expect(service.findById(99)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
