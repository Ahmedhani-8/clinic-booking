import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import { DateTime } from 'luxon';
import { APPOINTMENT_RESCHEDULE_MIN_NOTICE_MS } from './appointments.constants.js';
import { paginatedResult } from '../common/pagination.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import {
  Appointment,
  AppointmentStatus,
} from '../database/entities/appointment.entity.js';
import { AppointmentService } from '../database/entities/appointment-service.entity.js';
import { Doctor } from '../database/entities/doctor.entity.js';
import { DoctorService } from '../database/entities/doctor-service.entity.js';
import { Invoice } from '../database/entities/invoice.entity.js';
import { Leave } from '../database/entities/leave.entity.js';
import { Schedule } from '../database/entities/schedule.entity.js';
import { Service } from '../database/entities/service.entity.js';
import { UserRole } from '../database/entities/user.entity.js';
import type { AppointmentQueryDto } from './dto/appointment-query.dto.js';
import {
  AppointmentDoctorNotFoundError,
  AppointmentServicesInvalidError,
  AppointmentSlotUnavailableError,
  AppointmentTransitionError,
} from './appointments.interfaces.js';
import type {
  AppointmentsRepository,
  AppointmentRelations,
  BookingContext,
  BookingWrite,
} from './appointments.interfaces.js';

const SORT_COLUMNS = {
  id: 'appointment.id',
  startAt: 'appointment.startAt',
  endAt: 'appointment.endAt',
  status: 'appointment.status',
} as const;

const centsToDecimal = (cents: number): string =>
  `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;

@Injectable()
export class TypeOrmAppointmentsRepository implements AppointmentsRepository {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async quoteContext(doctorId: number, serviceIds: number[]) {
    const [doctor, services, offered] = await Promise.all([
      this.dataSource
        .getRepository(Doctor)
        .findOne({ where: { id: doctorId } }),
      this.dataSource.getRepository(Service).findBy({ id: In(serviceIds) }),
      this.dataSource.getRepository(DoctorService).findBy({ doctorId }),
    ]);
    return {
      doctorExists: doctor !== null,
      services,
      offeredServiceIds: offered.map((link) => link.serviceId),
    };
  }

  createBooking(
    patientId: number,
    doctorId: number,
    serviceIds: number[],
    startAt: Date,
    dayStart: Date,
    dayEnd: Date,
    buildWrite: (context: BookingContext) => BookingWrite,
  ): Promise<AppointmentRelations> {
    return this.dataSource.transaction(async (manager) => {
      const doctor = await manager.getRepository(Doctor).findOne({
        where: { id: doctorId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!doctor) {
        throw new AppointmentDoctorNotFoundError();
      }

      const context = await this.loadBookingContext(
        manager,
        doctorId,
        serviceIds,
        dayStart,
        dayEnd,
      );
      this.assertValidServices(context, serviceIds);
      const write = buildWrite(context);
      if (!(write.endAt.getTime() > startAt.getTime())) {
        throw new AppointmentSlotUnavailableError();
      }

      const appointments = manager.getRepository(Appointment);
      const appointment = await appointments.save(
        appointments.create({
          patientId,
          doctorId,
          startAt,
          endAt: write.endAt,
          status: AppointmentStatus.PENDING,
        }),
      );
      const appointmentServices = manager.getRepository(AppointmentService);
      await appointmentServices.save(
        serviceIds.map((serviceId) => {
          const currentService = context.services.find(
            (service) => service.id === serviceId,
          )!;
          return appointmentServices.create({
            appointmentId: appointment.id,
            serviceId,
            price: currentService.price,
          });
        }),
      );
      const invoices = manager.getRepository(Invoice);
      await invoices.save(
        invoices.create({
          appointmentId: appointment.id,
          subtotal: centsToDecimal(write.invoice.subtotalCents),
          discount: centsToDecimal(write.invoice.discountCents),
          fees: centsToDecimal(write.invoice.feesCents),
          total: centsToDecimal(write.invoice.totalCents),
        }),
      );

      return this.findRelations(
        manager.getRepository(Appointment),
        appointment.id,
      );
    });
  }

  async findVisibleById(
    id: number,
    actor: AuthenticatedUser,
  ): Promise<AppointmentRelations | null> {
    const builder = this.withRelations(
      this.dataSource
        .getRepository(Appointment)
        .createQueryBuilder('appointment'),
    ).where('appointment.id = :id', { id });
    this.applyVisibility(builder, actor);
    return builder.getOne() as Promise<AppointmentRelations | null>;
  }

  async findAll(query: AppointmentQueryDto, actor: AuthenticatedUser) {
    const builder = this.withRelations(
      this.dataSource
        .getRepository(Appointment)
        .createQueryBuilder('appointment'),
    );
    this.applyVisibility(builder, actor);
    if (query.status) {
      builder.andWhere('appointment.status = :status', {
        status: query.status,
      });
    }
    if (query.doctorId !== undefined) {
      builder.andWhere('appointment.doctorId = :doctorId', {
        doctorId: query.doctorId,
      });
    }
    if (query.dateFrom) {
      builder.andWhere('appointment.startAt >= :dateFrom', {
        dateFrom: new Date(query.dateFrom),
      });
    }
    if (query.dateTo) {
      const dateTo = /^\d{4}-\d{2}-\d{2}$/.test(query.dateTo)
        ? DateTime.fromISO(query.dateTo, { zone: 'UTC' })
            .plus({ days: 1 })
            .toJSDate()
        : new Date(query.dateTo);
      builder.andWhere('appointment.startAt < :dateTo', { dateTo });
    }
    if (query.search) {
      builder.andWhere(
        '(patient.name ILIKE :search OR doctorUser.name ILIKE :search)',
        { search: `%${query.search}%` },
      );
    }

    const [data, total] = await builder
      .distinct(true)
      .orderBy(SORT_COLUMNS[query.sortBy], query.sortOrder)
      .skip((query.page - 1) * query.limit)
      .take(query.limit)
      .getManyAndCount();

    return paginatedResult(query, data as AppointmentRelations[], total);
  }

  async findVisibleInvoice(
    id: number,
    actor: AuthenticatedUser,
  ): Promise<Invoice | null> {
    const appointment = await this.findVisibleById(id, actor);
    return appointment?.invoice ?? null;
  }

  reschedule(
    id: number,
    patientId: number,
    startAt: Date,
    now: Date,
    dayStart: Date,
    dayEnd: Date,
    buildEndAt: (context: BookingContext) => Date,
  ): Promise<AppointmentRelations> {
    return this.dataSource.transaction(async (manager) => {
      const appointment = await manager
        .getRepository(Appointment)
        .createQueryBuilder('appointment')
        .setLock('pessimistic_write')
        .where('appointment.id = :id', { id })
        .getOne();
      if (
        !appointment ||
        appointment.patientId !== patientId ||
        ![AppointmentStatus.PENDING, AppointmentStatus.CONFIRMED].includes(
          appointment.status,
        ) ||
        appointment.startAt.getTime() - now.getTime() <
          APPOINTMENT_RESCHEDULE_MIN_NOTICE_MS
      ) {
        throw new AppointmentTransitionError();
      }

      const doctor = await manager.getRepository(Doctor).findOne({
        where: { id: appointment.doctorId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!doctor) {
        throw new AppointmentDoctorNotFoundError();
      }
      const services = await manager
        .getRepository(AppointmentService)
        .findBy({ appointmentId: id });
      const serviceIds = services.map((item) => item.serviceId);
      const context = await this.loadBookingContext(
        manager,
        doctor.id,
        serviceIds,
        dayStart,
        dayEnd,
        id,
      );
      const endAt = buildEndAt(context);
      appointment.startAt = startAt;
      appointment.endAt = endAt;
      appointment.status = AppointmentStatus.PENDING;
      await manager.getRepository(Appointment).save(appointment);
      return this.findRelations(manager.getRepository(Appointment), id);
    });
  }

  updateStatus(
    id: number,
    expectedStatus: AppointmentStatus,
    status: AppointmentStatus,
  ): Promise<AppointmentRelations> {
    return this.dataSource.transaction(async (manager) => {
      const appointments = manager.getRepository(Appointment);
      const appointment = await appointments
        .createQueryBuilder('appointment')
        .setLock('pessimistic_write')
        .where('appointment.id = :id', { id })
        .getOne();
      if (!appointment) {
        throw new AppointmentTransitionError();
      }
      if (appointment.status !== expectedStatus) {
        throw new AppointmentTransitionError();
      }
      appointment.status = status;
      await appointments.save(appointment);
      return this.findRelations(appointments, id);
    });
  }

  private async loadBookingContext(
    manager: EntityManager,
    doctorId: number,
    serviceIds: number[],
    dayStart: Date,
    dayEnd: Date,
    ignoreAppointmentId?: number,
  ): Promise<BookingContext> {
    const [services, links, schedule, leaves, appointments] = await Promise.all(
      [
        manager.getRepository(Service).findBy({ id: In(serviceIds) }),
        manager.getRepository(DoctorService).findBy({ doctorId }),
        manager.getRepository(Schedule).find({
          where: { doctorId },
          order: { dayOfWeek: 'ASC', startTime: 'ASC' },
        }),
        manager.getRepository(Leave).find({ where: { doctorId } }),
        manager
          .getRepository(Appointment)
          .createQueryBuilder('appointment')
          .where('appointment.doctorId = :doctorId', { doctorId })
          .andWhere('appointment.status != :cancelled', {
            cancelled: AppointmentStatus.CANCELLED,
          })
          .andWhere('appointment.startAt < :dayEnd', { dayEnd })
          .andWhere('appointment.endAt > :dayStart', { dayStart })
          .andWhere(
            ignoreAppointmentId === undefined
              ? '1 = 1'
              : 'appointment.id != :ignoreAppointmentId',
            { ignoreAppointmentId },
          )
          .getMany(),
      ],
    );
    return {
      services,
      offeredServiceIds: links.map((link) => link.serviceId),
      schedule,
      leaves,
      appointments,
    };
  }

  private assertValidServices(
    context: BookingContext,
    serviceIds: number[],
  ): void {
    if (
      context.services.length !== new Set(serviceIds).size ||
      serviceIds.some((id) => !context.offeredServiceIds.includes(id))
    ) {
      throw new AppointmentServicesInvalidError();
    }
  }

  private withRelations(
    builder: ReturnType<Repository<Appointment>['createQueryBuilder']>,
  ) {
    return builder
      .leftJoinAndSelect('appointment.patient', 'patient')
      .leftJoinAndSelect('appointment.doctor', 'doctor')
      .leftJoinAndSelect('doctor.user', 'doctorUser')
      .leftJoinAndSelect('appointment.services', 'appointmentService')
      .leftJoinAndSelect('appointmentService.service', 'service')
      .leftJoinAndSelect('appointment.invoice', 'invoice');
  }

  private applyVisibility(
    builder: ReturnType<Repository<Appointment>['createQueryBuilder']>,
    actor: AuthenticatedUser,
  ): void {
    if (actor.role === UserRole.USER) {
      builder.andWhere('appointment.patientId = :actorId', {
        actorId: actor.id,
      });
    } else if (actor.role === UserRole.STAFF) {
      builder.andWhere('doctor.userId = :actorId', { actorId: actor.id });
    }
  }

  private async findRelations(
    repository: Repository<Appointment>,
    id: number,
  ): Promise<AppointmentRelations> {
    return repository.findOneOrFail({
      where: { id },
      relations: {
        patient: true,
        doctor: { user: true },
        services: { service: true },
        invoice: true,
      },
    }) as Promise<AppointmentRelations>;
  }
}
