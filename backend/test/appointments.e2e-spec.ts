import { INestApplication, ValidationPipe } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import type { UsersRepository } from '../src/auth/auth.interfaces.js';
import { PASSWORD_HASHER, USERS_REPOSITORY } from '../src/auth/auth.tokens.js';
import { JwtAuthGuard } from '../src/auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../src/auth/guards/roles.guard.js';
import { User, UserRole } from '../src/database/entities/user.entity.js';
import { AppointmentStatus } from '../src/database/entities/appointment.entity.js';
import { AppointmentsController } from '../src/appointments/appointments.controller.js';
import type {
  AppointmentRelations,
  AppointmentsRepository,
  BookingContext,
} from '../src/appointments/appointments.interfaces.js';
import {
  APPOINTMENTS_REPOSITORY,
  ACTIVITY_LOGGER,
} from '../src/appointments/appointments.tokens.js';
import { AppointmentsService } from '../src/appointments/appointments.service.js';
import { SlotCalculator, SLOT_CLOCK } from '../src/doctors/slot-calculator.js';
import type { ActivityLogger } from '../src/appointments/appointments.interfaces.js';
import { Service } from '../src/database/entities/service.entity.js';
import { Schedule } from '../src/database/entities/schedule.entity.js';

const TEST_SECRET = 'appointments-e2e-secret-for-tests';
const NOW = new Date('2026-01-12T08:00:00.000Z');

class FakeUsersRepository implements UsersRepository {
  private readonly users = [
    { id: 1, name: 'Admin', email: 'admin@example.test', role: UserRole.ADMIN },
    {
      id: 2,
      name: 'Patient',
      email: 'patient@example.test',
      role: UserRole.USER,
    },
    {
      id: 4,
      name: 'Other Patient',
      email: 'other@example.test',
      role: UserRole.USER,
    },
    {
      id: 3,
      name: 'Doctor',
      email: 'doctor@example.test',
      role: UserRole.STAFF,
    },
  ].map((user) =>
    Object.assign(new User(), { ...user, passwordHash: 'not-returned' }),
  );

  async findByEmail(email: string) {
    return this.users.find((user) => user.email === email) ?? null;
  }

  async findById(id: number) {
    return this.users.find((user) => user.id === id) ?? null;
  }

  async create() {
    throw new Error('Not used in appointment e2e tests');
  }
}

const seedAppointment = (): AppointmentRelations =>
  ({
    id: 1,
    patientId: 2,
    doctorId: 1,
    startAt: new Date('2026-01-15T09:00:00.000Z'),
    endAt: new Date('2026-01-15T09:30:00.000Z'),
    status: AppointmentStatus.PENDING,
    patient: Object.assign(new User(), { id: 2, name: 'Patient' }),
    doctor: {
      id: 1,
      userId: 3,
      specialty: 'General',
      user: { id: 3, name: 'Doctor' },
    },
    services: [{ serviceId: 1, price: '10.00' }],
    invoice: {
      id: 1,
      appointmentId: 1,
      subtotal: '10.00',
      discount: '0.00',
      fees: '5.00',
      total: '15.00',
    },
  }) as AppointmentRelations;

const bookingContext: BookingContext = {
  services: [
    Object.assign(new Service(), {
      id: 1,
      name: 'Consultation',
      durationMinutes: 30,
      price: '10.00',
    }),
  ],
  offeredServiceIds: [1],
  schedule: [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) =>
    Object.assign(new Schedule(), {
      dayOfWeek,
      startTime: '09:00',
      endTime: '12:00',
    }),
  ),
  leaves: [],
  appointments: [],
};

class FakeAppointmentsRepository implements AppointmentsRepository {
  appointment = seedAppointment();

  async quoteContext() {
    return {
      doctorExists: true,
      services: bookingContext.services,
      offeredServiceIds: [1],
    };
  }

  async createBooking(
    patientId: number,
    doctorId: number,
    serviceIds: number[],
    startAt: Date,
    _dayStart: Date,
    _dayEnd: Date,
    buildWrite: (context: BookingContext) => {
      endAt: Date;
      invoice: {
        subtotalCents: number;
        discountCents: number;
        feesCents: number;
        totalCents: number;
      };
    },
  ) {
    const result = buildWrite(bookingContext);
    this.appointment = {
      ...seedAppointment(),
      id: 2,
      patientId,
      doctorId,
      startAt,
      endAt: result.endAt,
      status: AppointmentStatus.PENDING,
      services: serviceIds.map((serviceId) => ({
        serviceId,
        price: '10.00',
      })),
      invoice: {
        id: 2,
        appointmentId: 2,
        subtotal: '10.00',
        discount: '0.00',
        fees: '5.00',
        total: '15.00',
      },
    } as AppointmentRelations;
    return this.appointment;
  }

  async findVisibleById(id: number, actor: { id: number; role: UserRole }) {
    if (
      id !== this.appointment.id ||
      (actor.role === UserRole.USER &&
        actor.id !== this.appointment.patientId) ||
      (actor.role === UserRole.STAFF &&
        actor.id !== this.appointment.doctor.userId)
    ) {
      return null;
    }
    return this.appointment;
  }

  async findAll(_query: any, actor: { id: number; role: UserRole }) {
    const visible = await this.findVisibleById(this.appointment.id, actor);
    const data = visible ? [visible] : [];
    return {
      data,
      meta: { page: 1, limit: 10, total: data.length, totalPages: data.length },
    };
  }

  async findVisibleInvoice(id: number, actor: { id: number; role: UserRole }) {
    return (await this.findVisibleById(id, actor))?.invoice ?? null;
  }

  async reschedule(
    id: number,
    patientId: number,
    startAt: Date,
    _now: Date,
    _dayStart: Date,
    _dayEnd: Date,
    buildEndAt: (context: BookingContext) => Date,
  ) {
    if (
      id !== this.appointment.id ||
      patientId !== this.appointment.patientId
    ) {
      throw new Error('Not found');
    }
    this.appointment.startAt = startAt;
    this.appointment.endAt = buildEndAt(bookingContext);
    this.appointment.status = AppointmentStatus.PENDING;
    return this.appointment;
  }

  async updateStatus(
    id: number,
    expected: AppointmentStatus,
    status: AppointmentStatus,
  ) {
    if (id !== this.appointment.id || this.appointment.status !== expected) {
      throw new Error('State changed');
    }
    this.appointment.status = status;
    return this.appointment;
  }
}

describe('Appointments API (e2e)', () => {
  let app: INestApplication<App>;
  let jwt: JwtService;
  let repository: FakeAppointmentsRepository;

  beforeEach(async () => {
    repository = new FakeAppointmentsRepository();
    const activityLogger: ActivityLogger = {
      record: vi.fn().mockResolvedValue(undefined),
      findAll: vi.fn(),
    };
    const module = await Test.createTestingModule({
      imports: [
        JwtModule.register({
          secret: TEST_SECRET,
          signOptions: { algorithm: 'HS256', expiresIn: '1h' },
        }),
        ThrottlerModule.forRoot([{ name: 'default', limit: 100, ttl: 60_000 }]),
      ],
      controllers: [AppointmentsController],
      providers: [
        AppointmentsService,
        SlotCalculator,
        JwtAuthGuard,
        RolesGuard,
        { provide: APPOINTMENTS_REPOSITORY, useValue: repository },
        { provide: ACTIVITY_LOGGER, useValue: activityLogger },
        { provide: USERS_REPOSITORY, useValue: new FakeUsersRepository() },
        {
          provide: PASSWORD_HASHER,
          useValue: { hash: async () => 'hash', verify: async () => true },
        },
        { provide: SLOT_CLOCK, useFactory: () => () => NOW },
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

  const tokenFor = (id: number) =>
    jwt.signAsync({ sub: id }, { algorithm: 'HS256' });

  it('restricts quote and booking to USER role', async () => {
    const staffToken = await tokenFor(3);
    await request(app.getHttpServer())
      .post('/api/appointments/quote')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ doctorId: 1, serviceIds: [1] })
      .expect(403);
  });

  it('returns 404 for appointments outside patient visibility', async () => {
    const otherPatientToken = await tokenFor(4);
    await request(app.getHttpServer())
      .get('/api/appointments/1')
      .set('Authorization', `Bearer ${otherPatientToken}`)
      .expect(404);
  });

  it('rejects invalid slots and client-supplied price fields', async () => {
    const patientToken = await tokenFor(2);
    await request(app.getHttpServer())
      .post('/api/appointments')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({
        doctorId: 1,
        serviceIds: [1],
        startAt: '2026-01-12T08:45:00.000Z',
      })
      .expect(409);
    await request(app.getHttpServer())
      .post('/api/appointments')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({
        doctorId: 1,
        serviceIds: [1],
        startAt: '2026-01-12T09:00:00.000Z',
        price: 1,
      })
      .expect(400);
  });

  it('reschedules and cancels an owned appointment', async () => {
    const patientToken = await tokenFor(2);
    const moved = await request(app.getHttpServer())
      .patch('/api/appointments/1/reschedule')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({ startAt: '2026-01-15T09:30:00.000Z' })
      .expect(200);
    expect(moved.body.startAt).toBe('2026-01-15T09:30:00.000Z');
    expect(moved.body.status).toBe(AppointmentStatus.PENDING);

    const cancelled = await request(app.getHttpServer())
      .patch('/api/appointments/1/cancel')
      .set('Authorization', `Bearer ${patientToken}`)
      .expect(200);
    expect(cancelled.body.status).toBe(AppointmentStatus.CANCELLED);
  });

  afterEach(async () => {
    await app.close();
  });
});
