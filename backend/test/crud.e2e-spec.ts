import { INestApplication, ValidationPipe } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { Service } from '../src/database/entities/service.entity.js';
import { Doctor } from '../src/database/entities/doctor.entity.js';
import { DoctorService as DoctorServiceEntity } from '../src/database/entities/doctor-service.entity.js';
import { User, UserRole } from '../src/database/entities/user.entity.js';
import { POSTGRES_ERROR_CODES } from '../src/database/postgres-error-codes.js';
import { ApiExceptionFilter } from '../src/common/filters/api-exception.filter.js';
import type { PaginatedResult } from '../src/common/pagination.js';
import { paginatedResult } from '../src/common/pagination.js';
import type {
  PasswordHasher,
  UsersRepository,
} from '../src/auth/auth.interfaces.js';
import { JwtAuthGuard } from '../src/auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../src/auth/guards/roles.guard.js';
import { PASSWORD_HASHER, USERS_REPOSITORY } from '../src/auth/auth.tokens.js';
import { ConfigService } from '@nestjs/config';
import { DoctorsController } from '../src/doctors/doctors.controller.js';
import type {
  CreateDoctorInput,
  DoctorsRepository,
  UpdateDoctorInput,
} from '../src/doctors/doctors.interfaces.js';
import {
  DoctorHasAppointmentsError,
  DoctorServiceIdsNotFoundError,
} from '../src/doctors/doctors.interfaces.js';
import { DOCTORS_REPOSITORY } from '../src/doctors/doctors.tokens.js';
import { DoctorsService } from '../src/doctors/doctors.service.js';
import type { DoctorsQueryDto } from '../src/doctors/dto/doctors-query.dto.js';
import { DoctorSchedulingService } from '../src/doctors/doctor-scheduling.service.js';
import { DOCTOR_SCHEDULING_REPOSITORY } from '../src/doctors/doctors.tokens.js';
import { SLOT_CLOCK, SlotCalculator } from '../src/doctors/slot-calculator.js';
import { ServicesController } from '../src/services/services.controller.js';
import type {
  CreateServiceInput,
  ServicesRepository,
  UpdateServiceInput,
} from '../src/services/services.interfaces.js';
import { SERVICES_REPOSITORY } from '../src/services/services.tokens.js';
import { ServicesService } from '../src/services/services.service.js';
import type { ServicesQueryDto } from '../src/services/dto/services-query.dto.js';
import { UsersController } from '../src/users/users.controller.js';
import type {
  CreateManagedUserInput,
  UpdateManagedUserInput,
  UsersManagementRepository,
} from '../src/users/users.interfaces.js';
import { USERS_MANAGEMENT_REPOSITORY } from '../src/users/users.tokens.js';
import { UsersService } from '../src/users/users.service.js';
import type { UsersQueryDto } from '../src/users/dto/users-query.dto.js';
import request from 'supertest';
import type { App } from 'supertest/types.js';

const TEST_SECRET = 'crud-e2e-secret-used-only-by-tests';

const databaseError = (code: string): Error =>
  Object.assign(new Error('database constraint'), {
    driverError: { code },
  });

class InMemoryUserStore implements UsersRepository, UsersManagementRepository {
  readonly users: User[] = [
    Object.assign(new User(), {
      id: 1,
      name: 'Admin',
      email: 'admin@example.test',
      passwordHash: 'hash:password-123',
      role: UserRole.ADMIN,
    }),
    Object.assign(new User(), {
      id: 2,
      name: 'Patient',
      email: 'patient@example.test',
      passwordHash: 'hash:password-123',
      role: UserRole.USER,
    }),
  ];
  private nextId = 3;

  async findByEmail(email: string): Promise<User | null> {
    return this.users.find((user) => user.email === email) ?? null;
  }

  async findById(id: number): Promise<User | null> {
    return this.users.find((user) => user.id === id) ?? null;
  }

  async findAll(query: UsersQueryDto): Promise<PaginatedResult<User>> {
    let rows = [...this.users];
    if (query.search) {
      const search = query.search.toLowerCase();
      rows = rows.filter(
        (user) =>
          user.name.toLowerCase().includes(search) ||
          user.email.toLowerCase().includes(search),
      );
    }
    if (query.role) {
      rows = rows.filter((user) => user.role === query.role);
    }
    return paginatedResult(
      query,
      rows.slice((query.page - 1) * query.limit, query.page * query.limit),
      rows.length,
    );
  }

  async create(input: CreateManagedUserInput): Promise<User> {
    if (await this.findByEmail(input.email)) {
      throw databaseError(POSTGRES_ERROR_CODES.UNIQUE_VIOLATION);
    }
    const user = Object.assign(new User(), { id: this.nextId++, ...input });
    this.users.push(user);
    return user;
  }

  async update(
    id: number,
    input: UpdateManagedUserInput,
  ): Promise<User | null> {
    const user = await this.findById(id);
    if (!user) {
      return null;
    }
    Object.assign(user, input);
    return user;
  }

  async delete(id: number): Promise<boolean> {
    const index = this.users.findIndex((user) => user.id === id);
    if (index < 0) {
      return false;
    }
    this.users.splice(index, 1);
    return true;
  }
}

class FakePasswordHasher implements PasswordHasher {
  async hash(password: string): Promise<string> {
    return `hash:${password}`;
  }

  async verify(hash: string, password: string): Promise<boolean> {
    return hash === `hash:${password}`;
  }
}

class InMemoryServicesRepository implements ServicesRepository {
  readonly services: Service[] = [
    Object.assign(new Service(), {
      id: 1,
      name: 'Consultation',
      price: '25.00',
      durationMinutes: 30,
    }),
  ];
  private nextId = 2;
  deletionConflict = false;

  async findAll(query: ServicesQueryDto) {
    let rows = [...this.services];
    if (query.search) {
      rows = rows.filter((service) =>
        service.name.toLowerCase().includes(query.search!.toLowerCase()),
      );
    }
    if (query.minPrice !== undefined) {
      rows = rows.filter((service) => Number(service.price) >= query.minPrice!);
    }
    if (query.maxPrice !== undefined) {
      rows = rows.filter((service) => Number(service.price) <= query.maxPrice!);
    }
    return paginatedResult(
      query,
      rows.slice((query.page - 1) * query.limit, query.page * query.limit),
      rows.length,
    );
  }

  async findById(id: number): Promise<Service | null> {
    return this.services.find((service) => service.id === id) ?? null;
  }

  async create(input: CreateServiceInput): Promise<Service> {
    const service = Object.assign(new Service(), {
      id: this.nextId++,
      ...input,
    });
    this.services.push(service);
    return service;
  }

  async update(id: number, input: UpdateServiceInput): Promise<Service | null> {
    const service = await this.findById(id);
    if (!service) {
      return null;
    }
    Object.assign(service, input);
    return service;
  }

  async delete(id: number): Promise<boolean> {
    if (this.deletionConflict) {
      throw databaseError(POSTGRES_ERROR_CODES.FOREIGN_KEY_VIOLATION);
    }
    const index = this.services.findIndex((service) => service.id === id);
    if (index < 0) {
      return false;
    }
    this.services.splice(index, 1);
    return true;
  }
}

class InMemoryDoctorsRepository implements DoctorsRepository {
  readonly doctors: Doctor[] = [];
  appointmentsExist = false;
  private nextId = 1;
  private nextUserId = 3;

  constructor(
    private readonly users: InMemoryUserStore,
    private readonly services: InMemoryServicesRepository,
  ) {}

  async findAll(query: DoctorsQueryDto): Promise<PaginatedResult<Doctor>> {
    let rows = [...this.doctors];
    if (query.search) {
      const search = query.search.toLowerCase();
      rows = rows.filter(
        (doctor) =>
          doctor.user.name.toLowerCase().includes(search) ||
          doctor.specialty.toLowerCase().includes(search),
      );
    }
    if (query.specialty) {
      rows = rows.filter((doctor) =>
        doctor.specialty.toLowerCase().includes(query.specialty!.toLowerCase()),
      );
    }
    if (query.serviceId !== undefined) {
      rows = rows.filter((doctor) =>
        doctor.services?.some(
          (service) => service.serviceId === query.serviceId,
        ),
      );
    }
    return paginatedResult(
      query,
      rows.slice((query.page - 1) * query.limit, query.page * query.limit),
      rows.length,
    );
  }

  async findById(id: number): Promise<Doctor | null> {
    return this.doctors.find((doctor) => doctor.id === id) ?? null;
  }

  async findByUserId(userId: number): Promise<Doctor | null> {
    return this.doctors.find((doctor) => doctor.userId === userId) ?? null;
  }

  async create(input: CreateDoctorInput): Promise<Doctor> {
    if (
      input.serviceIds.some(
        (id) => !this.services.services.some((service) => service.id === id),
      )
    ) {
      throw new DoctorServiceIdsNotFoundError();
    }
    const user = Object.assign(new User(), {
      id: this.nextUserId++,
      name: input.name,
      email: input.email,
      passwordHash: input.passwordHash,
      role: UserRole.STAFF,
    });
    this.users.users.push(user);
    const doctor = Object.assign(new Doctor(), {
      id: this.nextId++,
      userId: user.id,
      specialty: input.specialty,
      user,
      services: input.serviceIds.map((serviceId) =>
        Object.assign(new DoctorServiceEntity(), { serviceId }),
      ),
    });
    this.doctors.push(doctor);
    return doctor;
  }

  async update(id: number, input: UpdateDoctorInput): Promise<Doctor | null> {
    const doctor = await this.findById(id);
    if (!doctor) {
      return null;
    }
    if (
      input.serviceIds?.some(
        (serviceId) =>
          !this.services.services.some((service) => service.id === serviceId),
      )
    ) {
      throw new DoctorServiceIdsNotFoundError();
    }
    if (input.name !== undefined) {
      doctor.user.name = input.name;
    }
    if (input.specialty !== undefined) {
      doctor.specialty = input.specialty;
    }
    if (input.serviceIds !== undefined) {
      doctor.services = input.serviceIds.map((serviceId) =>
        Object.assign(new DoctorServiceEntity(), { serviceId }),
      );
    }
    return doctor;
  }

  async delete(id: number): Promise<boolean> {
    if (this.appointmentsExist) {
      throw new DoctorHasAppointmentsError();
    }
    const index = this.doctors.findIndex((doctor) => doctor.id === id);
    if (index < 0) {
      return false;
    }
    const [doctor] = this.doctors.splice(index, 1);
    await this.users.delete(doctor.userId);
    return true;
  }
}

describe('CRUD API (e2e)', () => {
  let app: INestApplication<App>;
  let jwtService: JwtService;
  let users: InMemoryUserStore;
  let services: InMemoryServicesRepository;
  let doctors: InMemoryDoctorsRepository;

  beforeEach(async () => {
    users = new InMemoryUserStore();
    services = new InMemoryServicesRepository();
    doctors = new InMemoryDoctorsRepository(users, services);
    const module = await Test.createTestingModule({
      imports: [
        JwtModule.register({
          secret: TEST_SECRET,
          signOptions: { algorithm: 'HS256', expiresIn: '1h' },
        }),
        ThrottlerModule.forRoot([{ name: 'default', limit: 100, ttl: 60_000 }]),
      ],
      controllers: [ServicesController, DoctorsController, UsersController],
      providers: [
        ServicesService,
        DoctorsService,
        DoctorSchedulingService,
        SlotCalculator,
        UsersService,
        JwtAuthGuard,
        RolesGuard,
        { provide: SERVICES_REPOSITORY, useValue: services },
        { provide: DOCTORS_REPOSITORY, useValue: doctors },
        { provide: USERS_REPOSITORY, useValue: users },
        { provide: USERS_MANAGEMENT_REPOSITORY, useValue: users },
        { provide: PASSWORD_HASHER, useClass: FakePasswordHasher },
        {
          provide: DOCTOR_SCHEDULING_REPOSITORY,
          useValue: {
            findSchedule: vi.fn().mockResolvedValue([]),
            replaceSchedule: vi.fn().mockResolvedValue([]),
            findLeaves: vi.fn().mockResolvedValue([]),
            findLeaveById: vi.fn().mockResolvedValue(null),
            findOverlappingLeave: vi.fn().mockResolvedValue(null),
            createLeave: vi.fn(),
            deleteLeave: vi.fn().mockResolvedValue(true),
            findAppointmentsOnDate: vi.fn().mockResolvedValue([]),
            countAppointmentsInPeriod: vi.fn().mockResolvedValue(0),
            findServices: vi.fn().mockResolvedValue([]),
            findOfferedServiceIds: vi.fn().mockResolvedValue([]),
          },
        },
        {
          provide: SLOT_CLOCK,
          useFactory: () => () => new Date('2026-01-10T08:00:00.000Z'),
        },
        { provide: ConfigService, useValue: { get: () => 'UTC' } },
        { provide: APP_GUARD, useExisting: JwtAuthGuard },
        { provide: APP_GUARD, useExisting: RolesGuard },
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: APP_FILTER, useClass: ApiExceptionFilter },
      ],
    }).compile();

    app = module.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
    jwtService = module.get(JwtService);
  });

  const tokenFor = async (id: number) =>
    jwtService.signAsync({ sub: id }, { algorithm: 'HS256' });

  it('supports service CRUD, pagination and numeric prices', async () => {
    const adminToken = await tokenFor(1);
    const userToken = await tokenFor(2);
    const created = await request(app.getHttpServer())
      .post('/api/services')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Follow-up', price: 12.5, durationMinutes: 20 })
      .expect(201);
    expect(created.body.price).toBe(12.5);

    const list = await request(app.getHttpServer())
      .get('/api/services?page=1&limit=1&minPrice=10&maxPrice=20')
      .set('Authorization', `Bearer ${userToken}`)
      .expect(200);
    expect(list.body).toMatchObject({
      data: [{ id: created.body.id, price: 12.5 }],
      meta: { page: 1, limit: 1, total: 1, totalPages: 1 },
    });

    await request(app.getHttpServer())
      .get(`/api/services/${created.body.id}`)
      .set('Authorization', `Bearer ${userToken}`)
      .expect(200);
    await request(app.getHttpServer())
      .patch(`/api/services/${created.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ price: 19.99 })
      .expect(200)
      .expect(({ body }) => expect(body.price).toBe(19.99));
    await request(app.getHttpServer())
      .delete(`/api/services/${created.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(204);
  });

  it('creates, lists, updates and deletes doctors while hiding email from USER', async () => {
    const adminToken = await tokenFor(1);
    const userToken = await tokenFor(2);
    await request(app.getHttpServer())
      .post('/api/doctors')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Dr. Invalid',
        email: 'invalid-doctor@example.test',
        password: 'password-123',
        specialty: 'Cardiology',
        serviceIds: [999],
      })
      .expect(404);
    const created = await request(app.getHttpServer())
      .post('/api/doctors')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Dr. Example',
        email: 'doctor@example.test',
        password: 'password-123',
        specialty: 'Cardiology',
        serviceIds: [1],
      })
      .expect(201);
    expect(created.body.email).toBe('doctor@example.test');

    const userView = await request(app.getHttpServer())
      .get(`/api/doctors/${created.body.id}`)
      .set('Authorization', `Bearer ${userToken}`)
      .expect(200);
    expect(userView.body).not.toHaveProperty('email');
    await request(app.getHttpServer())
      .get('/api/doctors?serviceId=1&specialty=cardio')
      .set('Authorization', `Bearer ${userToken}`)
      .expect(200)
      .expect(({ body }) => {
        expect(body.data).toHaveLength(1);
        expect(body.data[0]).not.toHaveProperty('email');
      });
    await request(app.getHttpServer())
      .patch(`/api/doctors/${created.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Dr. Updated', serviceIds: [] })
      .expect(200)
      .expect(({ body }) =>
        expect(body).toMatchObject({ name: 'Dr. Updated', serviceIds: [] }),
      );
    await request(app.getHttpServer())
      .delete(`/api/doctors/${created.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(204);
    expect(
      users.users.some((user) => user.email === 'doctor@example.test'),
    ).toBe(false);
  });

  it('rejects doctor deletion with appointments and nonexistent records', async () => {
    const adminToken = await tokenFor(1);
    const created = await request(app.getHttpServer())
      .post('/api/doctors')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Dr. Example',
        email: 'doctor@example.test',
        password: 'password-123',
        specialty: 'Cardiology',
        serviceIds: [1],
      })
      .expect(201);
    doctors.appointmentsExist = true;
    const conflict = await request(app.getHttpServer())
      .delete(`/api/doctors/${created.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(409);
    expect(conflict.body).toMatchObject({
      statusCode: 409,
      path: `/api/doctors/${created.body.id}`,
    });
    await request(app.getHttpServer())
      .get('/api/doctors/999')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(404);
  });

  it('supports admin user CRUD without returning password hashes', async () => {
    const adminToken = await tokenFor(1);
    const created = await request(app.getHttpServer())
      .post('/api/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'New User',
        email: 'new@example.test',
        password: 'password-123',
        role: UserRole.USER,
      })
      .expect(201);
    expect(created.body).not.toHaveProperty('passwordHash');
    const duplicate = await request(app.getHttpServer())
      .post('/api/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Duplicate',
        email: 'new@example.test',
        password: 'password-123',
        role: UserRole.USER,
      })
      .expect(409);
    expect(duplicate.body.message).toMatch(/unique value already exists/i);
    await request(app.getHttpServer())
      .get('/api/users?page=1&limit=1&role=USER')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200)
      .expect(({ body }) =>
        expect(body.meta).toMatchObject({ page: 1, limit: 1 }),
      );
    await request(app.getHttpServer())
      .get(`/api/users/${created.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200)
      .expect(({ body }) => expect(body).not.toHaveProperty('passwordHash'));
    await request(app.getHttpServer())
      .patch(`/api/users/${created.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Renamed', role: UserRole.ADMIN })
      .expect(200)
      .expect(({ body }) => expect(body.name).toBe('Renamed'));
    await request(app.getHttpServer())
      .delete(`/api/users/${created.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(204);
  });

  it('enforces user management rules, validation, authorization and error shape', async () => {
    const adminToken = await tokenFor(1);
    const userToken = await tokenFor(2);
    await request(app.getHttpServer())
      .get('/api/services')
      .expect(401)
      .expect(({ body }) =>
        expect(body).toMatchObject({
          statusCode: 401,
          path: '/api/services',
          timestamp: expect.any(String),
        }),
      );
    await request(app.getHttpServer())
      .post('/api/services')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ name: 'Denied', price: 1, durationMinutes: 1 })
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/users')
      .set('Authorization', `Bearer ${userToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .post('/api/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Invalid Staff',
        email: 'staff@example.test',
        password: 'password-123',
        role: UserRole.STAFF,
      })
      .expect(400);
    await request(app.getHttpServer())
      .get('/api/services?limit=51')
      .set('Authorization', `Bearer ${userToken}`)
      .expect(400);
    await request(app.getHttpServer())
      .get('/api/services?sortBy=passwordHash')
      .set('Authorization', `Bearer ${userToken}`)
      .expect(400);
    services.deletionConflict = true;
    await request(app.getHttpServer())
      .delete('/api/services/1')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(409)
      .expect(({ body }) =>
        expect(body.message).toMatch(/referenced by other data/i),
      );
    await request(app.getHttpServer())
      .post('/api/services')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Invalid', price: -1, durationMinutes: 0 })
      .expect(400);
    await request(app.getHttpServer())
      .patch('/api/users/1')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ role: UserRole.USER })
      .expect(409);
    await request(app.getHttpServer())
      .delete('/api/users/1')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(409);
    await request(app.getHttpServer())
      .get('/api/users/999')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(404);
  });

  afterEach(async () => {
    await app.close();
  });
});
