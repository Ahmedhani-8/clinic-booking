import { INestApplication, ValidationPipe } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import type { UsersRepository } from '../src/auth/auth.interfaces.js';
import { USERS_REPOSITORY } from '../src/auth/auth.tokens.js';
import { JwtAuthGuard } from '../src/auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../src/auth/guards/roles.guard.js';
import { DoctorSchedulingService } from '../src/doctors/doctor-scheduling.service.js';
import { DoctorsController } from '../src/doctors/doctors.controller.js';
import type {
  DoctorsRepository,
  CreateDoctorInput,
  UpdateDoctorInput,
} from '../src/doctors/doctors.interfaces.js';
import {
  DOCTORS_REPOSITORY,
  DOCTOR_SCHEDULING_REPOSITORY,
} from '../src/doctors/doctors.tokens.js';
import type { DoctorsQueryDto } from '../src/doctors/dto/doctors-query.dto.js';
import type { DoctorSchedulingRepository } from '../src/doctors/scheduling.interfaces.js';
import { SLOT_CLOCK, SlotCalculator } from '../src/doctors/slot-calculator.js';
import { Doctor } from '../src/database/entities/doctor.entity.js';
import { Schedule } from '../src/database/entities/schedule.entity.js';
import { Leave } from '../src/database/entities/leave.entity.js';
import { Appointment } from '../src/database/entities/appointment.entity.js';
import { Service } from '../src/database/entities/service.entity.js';
import { User, UserRole } from '../src/database/entities/user.entity.js';
import { PASSWORD_HASHER } from '../src/auth/auth.tokens.js';
import { DoctorsService } from '../src/doctors/doctors.service.js';
import { LeaveOverlapError } from '../src/doctors/scheduling.interfaces.js';

const TEST_SECRET = 'doctor-scheduling-e2e-test-secret';

class FakeUsersRepository implements UsersRepository {
  readonly users = [
    Object.assign(new User(), {
      id: 1,
      name: 'Admin',
      email: 'admin@example.test',
      passwordHash: 'hash',
      role: UserRole.ADMIN,
    }),
    Object.assign(new User(), {
      id: 2,
      name: 'Owner',
      email: 'owner@example.test',
      passwordHash: 'hash',
      role: UserRole.STAFF,
    }),
    Object.assign(new User(), {
      id: 3,
      name: 'Other Staff',
      email: 'other@example.test',
      passwordHash: 'hash',
      role: UserRole.STAFF,
    }),
  ];

  findByEmail(email: string) {
    return Promise.resolve(
      this.users.find((user) => user.email === email) ?? null,
    );
  }

  findById(id: number) {
    return Promise.resolve(this.users.find((user) => user.id === id) ?? null);
  }

  create() {
    throw new Error('Not used');
  }
}

class FakeDoctorsRepository implements DoctorsRepository {
  readonly doctor = Object.assign(new Doctor(), {
    id: 1,
    userId: 2,
    specialty: 'Cardiology',
    user: Object.assign(new User(), {
      id: 2,
      name: 'Owner',
      email: 'owner@example.test',
      role: UserRole.STAFF,
    }),
    services: [],
  });

  findAll(_query: DoctorsQueryDto) {
    return Promise.resolve({
      data: [this.doctor],
      meta: { page: 1, limit: 10, total: 1, totalPages: 1 },
    });
  }

  findById(id: number) {
    return Promise.resolve(id === 1 ? this.doctor : null);
  }

  findByUserId(userId: number) {
    return Promise.resolve(this.doctor.userId === userId ? this.doctor : null);
  }

  create(_input: CreateDoctorInput) {
    return Promise.resolve(this.doctor);
  }

  update(_id: number, _input: UpdateDoctorInput) {
    return Promise.resolve(this.doctor);
  }

  delete() {
    return Promise.resolve(true);
  }
}

class FakeSchedulingRepository implements DoctorSchedulingRepository {
  schedule: Schedule[] = [];
  leaves: Leave[] = [];
  overlapLeave = false;

  findServices(ids: number[]) {
    return Promise.resolve(
      ids.includes(1)
        ? [
            Object.assign(new Service(), {
              id: 1,
              name: 'Consult',
              durationMinutes: 30,
              price: '25.00',
            }),
          ]
        : [],
    );
  }

  findOfferedServiceIds(_doctorId: number) {
    return Promise.resolve([1]);
  }

  findSchedule(_doctorId: number) {
    return Promise.resolve(this.schedule);
  }

  async replaceSchedule(
    _doctorId: number,
    periods: Array<{ dayOfWeek: number; startTime: string; endTime: string }>,
  ) {
    this.schedule = periods.map((period, index) =>
      Object.assign(new Schedule(), { id: index + 1, doctorId: 1, ...period }),
    );
    return this.schedule;
  }

  findLeaves(_doctorId: number) {
    return Promise.resolve(this.leaves);
  }

  findLeaveById(doctorId: number, leaveId: number) {
    return Promise.resolve(
      this.leaves.find(
        (leave) => leave.doctorId === doctorId && leave.id === leaveId,
      ) ?? null,
    );
  }

  findOverlappingLeave(
    _doctorId: number,
    _startDate: string,
    _endDate: string,
  ) {
    return Promise.resolve(
      this.overlapLeave
        ? Object.assign(new Leave(), {
            id: 10,
            doctorId: 1,
            startDate: '2026-02-10',
            endDate: '2026-02-12',
          })
        : null,
    );
  }

  async createLeave(doctorId: number, startDate: string, endDate: string) {
    if (this.overlapLeave) {
      throw new LeaveOverlapError();
    }
    const leave = Object.assign(new Leave(), {
      id: this.leaves.length + 1,
      doctorId,
      startDate,
      endDate,
    });
    this.leaves.push(leave);
    return leave;
  }

  async deleteLeave(doctorId: number, leaveId: number) {
    const index = this.leaves.findIndex(
      (leave) => leave.doctorId === doctorId && leave.id === leaveId,
    );
    if (index < 0) return false;
    this.leaves.splice(index, 1);
    return true;
  }

  findAppointmentsOnDate() {
    return Promise.resolve([] as Appointment[]);
  }

  countAppointmentsInPeriod() {
    return Promise.resolve(0);
  }
}

describe('Doctor scheduling API (e2e)', () => {
  let app: INestApplication<App>;
  let jwt: JwtService;
  let scheduling: FakeSchedulingRepository;

  beforeEach(async () => {
    const users = new FakeUsersRepository();
    scheduling = new FakeSchedulingRepository();
    const module = await Test.createTestingModule({
      imports: [
        JwtModule.register({
          secret: TEST_SECRET,
          signOptions: { algorithm: 'HS256', expiresIn: '1h' },
        }),
        ThrottlerModule.forRoot([{ name: 'default', limit: 100, ttl: 60_000 }]),
      ],
      controllers: [DoctorsController],
      providers: [
        DoctorsService,
        DoctorSchedulingService,
        SlotCalculator,
        JwtAuthGuard,
        RolesGuard,
        { provide: DOCTORS_REPOSITORY, useClass: FakeDoctorsRepository },
        { provide: DOCTOR_SCHEDULING_REPOSITORY, useValue: scheduling },
        { provide: USERS_REPOSITORY, useValue: users },
        {
          provide: PASSWORD_HASHER,
          useValue: { hash: async () => 'hash', verify: async () => true },
        },
        {
          provide: SLOT_CLOCK,
          useFactory: () => () => new Date('2026-01-10T08:00:00.000Z'),
        },
        { provide: ConfigService, useValue: { get: () => 'UTC' } },
        { provide: APP_GUARD, useExisting: JwtAuthGuard },
        { provide: APP_GUARD, useExisting: RolesGuard },
        { provide: APP_GUARD, useClass: ThrottlerGuard },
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
    jwt = module.get(JwtService);
  });

  const token = (id: number) =>
    jwt.signAsync({ sub: id }, { algorithm: 'HS256' });

  it('returns 403 when a staff member acts on another doctor', async () => {
    const staffToken = await token(3);
    await request(app.getHttpServer())
      .put('/api/doctors/1/schedule')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ periods: [] })
      .expect(403);
  });

  it('rejects overlapping schedule periods', async () => {
    const ownerToken = await token(2);
    await request(app.getHttpServer())
      .put('/api/doctors/1/schedule')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        periods: [
          { dayOfWeek: 1, startTime: '09:00', endTime: '11:00' },
          { dayOfWeek: 1, startTime: '10:30', endTime: '12:00' },
        ],
      })
      .expect(400);
  });

  it('rejects overlapping leaves with 409', async () => {
    const adminToken = await token(1);
    scheduling.overlapLeave = true;
    await request(app.getHttpServer())
      .post('/api/doctors/1/leaves')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ startDate: '2026-02-10', endDate: '2026-02-12' })
      .expect(409);
  });

  it('rejects nonexistent or unoffered services', async () => {
    const userToken = await token(1);
    await request(app.getHttpServer())
      .get('/api/doctors/1/slots?date=2026-02-10&serviceIds=999')
      .set('Authorization', `Bearer ${userToken}`)
      .expect(400);
  });

  afterEach(async () => {
    await app.close();
  });
});
