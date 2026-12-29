import { ConflictException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppointmentStatus } from '../database/entities/appointment.entity.js';
import { UserRole } from '../database/entities/user.entity.js';
import { SlotCalculator } from '../doctors/slot-calculator.js';
import type {
  ActivityLogger,
  AppointmentsRepository,
  AppointmentRelations,
  BookingContext,
} from './appointments.interfaces.js';
import { AppointmentsService } from './appointments.service.js';
import { calculateInvoice } from './invoice-calculator.js';
import { AppointmentQueryDto } from './dto/appointment-query.dto.js';

const NOW = new Date('2026-01-12T08:00:00.000Z');

const appointmentRecord = (
  startAt = '2026-01-15T07:00:00.000Z',
): AppointmentRelations =>
  ({
    id: 1,
    patientId: 2,
    doctorId: 1,
    startAt: new Date(startAt),
    endAt: new Date(new Date(startAt).getTime() + 30 * 60_000),
    status: AppointmentStatus.PENDING,
    patient: { id: 2, name: 'Patient' },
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

const context: BookingContext = {
  services: [
    { id: 1, durationMinutes: 30, price: '10.00' } as any,
    { id: 2, durationMinutes: 15, price: '5.00' } as any,
  ],
  offeredServiceIds: [1, 2],
  schedule: [
    { dayOfWeek: 1, startTime: '09:00', endTime: '12:00' } as any,
    { dayOfWeek: 2, startTime: '09:00', endTime: '12:00' } as any,
    { dayOfWeek: 3, startTime: '09:00', endTime: '12:00' } as any,
    { dayOfWeek: 4, startTime: '09:00', endTime: '12:00' } as any,
    { dayOfWeek: 5, startTime: '09:00', endTime: '12:00' } as any,
    { dayOfWeek: 6, startTime: '09:00', endTime: '12:00' } as any,
    { dayOfWeek: 0, startTime: '09:00', endTime: '12:00' } as any,
  ],
  leaves: [],
  appointments: [],
};

class FakeAppointmentsRepository implements AppointmentsRepository {
  record = appointmentRecord();
  updateStatusCalls: Array<[AppointmentStatus, AppointmentStatus]> = [];
  rescheduleCalls = 0;

  async quoteContext() {
    return {
      doctorExists: true,
      services: context.services,
      offeredServiceIds: [1, 2],
    };
  }

  async createBooking(
    _patientId: number,
    _doctorId: number,
    _serviceIds: number[],
    _startAt: Date,
    _dayStart: Date,
    _dayEnd: Date,
    buildWrite: (value: BookingContext) => {
      endAt: Date;
      invoice: ReturnType<typeof calculateInvoice>;
    },
  ): Promise<AppointmentRelations> {
    const write = buildWrite({
      ...context,
      services: context.services.filter((service) =>
        _serviceIds.includes(service.id),
      ),
    });
    this.record.endAt = write.endAt;
    return this.record;
  }

  async findVisibleById(id: number, actor: { id: number; role: UserRole }) {
    if (
      id !== this.record.id ||
      (actor.role === UserRole.USER && actor.id !== this.record.patientId) ||
      (actor.role === UserRole.STAFF && actor.id !== this.record.doctor.userId)
    ) {
      return null;
    }
    return this.record;
  }

  async findAll(_query: AppointmentQueryDto) {
    return {
      data: [this.record],
      meta: { page: 1, limit: 10, total: 1, totalPages: 1 },
    };
  }

  async findVisibleInvoice(id: number, actor: { id: number; role: UserRole }) {
    const visible = await this.findVisibleById(id, actor);
    return visible?.invoice ?? null;
  }

  async reschedule(
    _id: number,
    _patientId: number,
    startAt: Date,
    _now: Date,
    _dayStart: Date,
    _dayEnd: Date,
    buildEndAt: (value: BookingContext) => Date,
  ) {
    this.rescheduleCalls += 1;
    this.record.startAt = startAt;
    const serviceIds = this.record.services.map((service) => service.serviceId);
    this.record.endAt = buildEndAt({
      ...context,
      services: context.services.filter((service) =>
        serviceIds.includes(service.id),
      ),
    });
    this.record.status = AppointmentStatus.PENDING;
    return this.record;
  }

  async updateStatus(
    _id: number,
    expected: AppointmentStatus,
    status: AppointmentStatus,
  ) {
    this.updateStatusCalls.push([expected, status]);
    this.record.status = status;
    return this.record;
  }
}

describe('AppointmentsService', () => {
  let service: AppointmentsService;
  let repository: FakeAppointmentsRepository;
  let logger: ActivityLogger;
  let clock: () => Date;
  let recordActivity: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    repository = new FakeAppointmentsRepository();
    recordActivity = vi.fn().mockResolvedValue(undefined);
    logger = {
      record: recordActivity,
      findAll: vi.fn().mockResolvedValue({
        data: [],
        meta: { page: 1, limit: 10, total: 0, totalPages: 0 },
      }),
    };
    clock = () => NOW;
    service = new AppointmentsService(
      repository,
      logger,
      new SlotCalculator(clock),
      clock,
      { get: () => 'UTC' } as ConfigService,
    );
  });

  it('allows valid status transitions and rejects invalid ones', async () => {
    const staff = {
      id: 3,
      name: 'Doctor',
      email: 'doctor@example.test',
      role: UserRole.STAFF,
    };
    await service.changeStatus(
      1,
      { status: AppointmentStatus.CONFIRMED },
      staff,
    );
    repository.record.startAt = new Date('2026-01-11T07:00:00.000Z');
    await service.changeStatus(
      1,
      { status: AppointmentStatus.COMPLETED },
      staff,
    );
    await expect(
      service.changeStatus(1, { status: AppointmentStatus.PENDING }, staff),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('permits rescheduling exactly 24 hours before start, but not earlier than that', async () => {
    repository.record = appointmentRecord('2026-01-13T08:00:00.000Z');
    await service.reschedule(
      1,
      { startAt: '2026-01-14T09:00:00.000Z' },
      {
        id: 2,
        name: 'Patient',
        email: 'patient@example.test',
        role: UserRole.USER,
      },
    );
    expect(repository.rescheduleCalls).toBe(1);

    repository.record = appointmentRecord('2026-01-13T07:59:59.999Z');
    await expect(
      service.reschedule(
        1,
        { startAt: '2026-01-14T09:00:00.000Z' },
        {
          id: 2,
          name: 'Patient',
          email: 'patient@example.test',
          role: UserRole.USER,
        },
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('permits patient cancellation at the 24-hour boundary only', async () => {
    repository.record = appointmentRecord('2026-01-13T08:00:00.000Z');
    await service.cancel(1, {
      id: 2,
      name: 'Patient',
      email: 'patient@example.test',
      role: UserRole.USER,
    });
    expect(repository.record.status).toBe(AppointmentStatus.CANCELLED);

    repository.record = appointmentRecord('2026-01-13T07:59:59.999Z');
    await expect(
      service.cancel(1, {
        id: 2,
        name: 'Patient',
        email: 'patient@example.test',
        role: UserRole.USER,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('keeps a booking successful if post-commit activity logging fails', async () => {
    repository.createBooking = async (
      _patientId,
      _doctorId,
      serviceIds,
      _startAt,
      _dayStart,
      _dayEnd,
      buildWrite,
    ) => {
      const write = buildWrite({
        ...context,
        services: context.services.filter((service) =>
          serviceIds.includes(service.id),
        ),
      });
      repository.record.endAt = write.endAt;
      return repository.record;
    };
    recordActivity.mockRejectedValue(new Error('Mongo unavailable'));

    const result = await service.create(
      {
        doctorId: 1,
        serviceIds: [1],
        startAt: '2026-01-12T09:00:00.000Z',
      },
      {
        id: 2,
        name: 'Patient',
        email: 'patient@example.test',
        role: UserRole.USER,
      },
    );

    expect(result.id).toBe(1);
    expect(recordActivity).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'create', entityId: '1' }),
    );
  });

  it('returns a quote without mutating appointment storage', async () => {
    const result = await service.quote({ doctorId: 1, serviceIds: [1, 2] });
    expect(result).toEqual({
      durationMinutes: 45,
      subtotal: 15,
      discount: 1.5,
      fees: 5,
      total: 18.5,
    });
    expect(repository.rescheduleCalls).toBe(0);
  });
});
