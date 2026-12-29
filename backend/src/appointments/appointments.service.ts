import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DateTime } from 'luxon';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { UserRole } from '../database/entities/user.entity.js';
import { AppointmentStatus } from '../database/entities/appointment.entity.js';
import { SlotCalculator, SLOT_CLOCK } from '../doctors/slot-calculator.js';
import { APPOINTMENT_RESCHEDULE_MIN_NOTICE_MS } from './appointments.constants.js';
import type { AppointmentQueryDto } from './dto/appointment-query.dto.js';
import type { AppointmentStatusDto } from './dto/appointment-status.dto.js';
import type { CreateAppointmentDto } from './dto/create-appointment.dto.js';
import type { QuoteAppointmentDto } from './dto/quote-appointment.dto.js';
import type { RescheduleAppointmentDto } from './dto/reschedule-appointment.dto.js';
import {
  AppointmentDoctorNotFoundError,
  AppointmentServicesInvalidError,
  AppointmentSlotUnavailableError,
  AppointmentTransitionError,
} from './appointments.interfaces.js';
import type {
  ActivityLogger,
  AppointmentsRepository,
  AppointmentRelations,
  BookingContext,
} from './appointments.interfaces.js';
import {
  ACTIVITY_LOGGER,
  APPOINTMENTS_REPOSITORY,
} from './appointments.tokens.js';
import {
  calculateInvoice,
  invoiceAmountsToJson,
} from './invoice-calculator.js';

@Injectable()
export class AppointmentsService {
  private readonly logger = new Logger(AppointmentsService.name);
  private readonly timezone: string;

  constructor(
    @Inject(APPOINTMENTS_REPOSITORY)
    private readonly appointmentsRepository: AppointmentsRepository,
    @Inject(ACTIVITY_LOGGER)
    private readonly activityLogger: ActivityLogger,
    private readonly slotCalculator: SlotCalculator,
    @Inject(SLOT_CLOCK) private readonly now: () => Date,
    configService: ConfigService,
  ) {
    this.timezone =
      configService.get<string>('CLINIC_TIMEZONE') ?? 'Asia/Hebron';
  }

  async quote(input: QuoteAppointmentDto) {
    const context = await this.appointmentsRepository.quoteContext(
      input.doctorId,
      input.serviceIds,
    );
    if (!context.doctorExists) {
      throw new NotFoundException('Doctor not found');
    }
    if (
      context.services.length !== new Set(input.serviceIds).size ||
      input.serviceIds.some((id) => !context.offeredServiceIds.includes(id))
    ) {
      throw new BadRequestException(
        'Selected services are invalid or not offered by this doctor',
      );
    }
    const services = input.serviceIds.map((id) =>
      context.services.find((service) => service.id === id)!,
    );
    const durationMinutes = services.reduce(
      (total, service) => total + service.durationMinutes,
      0,
    );
    return {
      durationMinutes,
      ...invoiceAmountsToJson(
        calculateInvoice(services.map((service) => service.price)),
      ),
    };
  }

  async create(input: CreateAppointmentDto, actor: AuthenticatedUser) {
    const startAt = this.parseInstant(input.startAt);
    const day = DateTime.fromJSDate(startAt, { zone: 'utc' }).setZone(
      this.timezone,
    );
    const dayStart = day.startOf('day').toUTC().toJSDate();
    const dayEnd = day.startOf('day').plus({ days: 1 }).toUTC().toJSDate();

    try {
      const appointment = await this.appointmentsRepository.createBooking(
        actor.id,
        input.doctorId,
        input.serviceIds,
        startAt,
        dayStart,
        dayEnd,
        (context) => {
          const { services, slots } = this.availableSlots(
            context,
            input.serviceIds,
            day.toISODate()!,
          );
          const slot = slots.find(
            (candidate) => Date.parse(candidate.startAt) === startAt.getTime(),
          );
          if (!slot) {
            throw new AppointmentSlotUnavailableError();
          }
          return {
            endAt: new Date(slot.endAt),
            invoice: calculateInvoice(services.map((service) => service.price)),
          };
        },
      );
      await this.recordActivity({
        userId: actor.id,
        action: 'create',
        entity: 'appointment',
        entityId: String(appointment.id),
        metadata: { doctorId: input.doctorId },
      });
      return this.toResponse(appointment);
    } catch (error) {
      this.mapRepositoryError(error);
    }
  }

  async findAll(query: AppointmentQueryDto, actor: AuthenticatedUser) {
    const result = await this.appointmentsRepository.findAll(query, actor);
    return {
      ...result,
      data: result.data.map((appointment) => this.toResponse(appointment)),
    };
  }

  async findById(id: number, actor: AuthenticatedUser) {
    const appointment = await this.appointmentsRepository.findVisibleById(
      id,
      actor,
    );
    if (!appointment) {
      throw new NotFoundException('Appointment not found');
    }
    return this.toResponse(appointment);
  }

  async findInvoice(id: number, actor: AuthenticatedUser) {
    const invoice = await this.appointmentsRepository.findVisibleInvoice(
      id,
      actor,
    );
    if (!invoice) {
      throw new NotFoundException('Appointment not found');
    }
    return {
      id: invoice.id,
      appointmentId: invoice.appointmentId,
      subtotal: Number(invoice.subtotal),
      discount: Number(invoice.discount),
      fees: Number(invoice.fees),
      total: Number(invoice.total),
    };
  }

  async reschedule(
    id: number,
    input: RescheduleAppointmentDto,
    actor: AuthenticatedUser,
  ) {
    const current = await this.appointmentsRepository.findVisibleById(
      id,
      actor,
    );
    if (
      !current ||
      actor.role !== UserRole.USER ||
      current.patientId !== actor.id
    ) {
      throw new NotFoundException('Appointment not found');
    }
    const now = this.now();
    if (
      !['PENDING', 'CONFIRMED'].includes(current.status) ||
      current.startAt.getTime() - now.getTime() <
        APPOINTMENT_RESCHEDULE_MIN_NOTICE_MS
    ) {
      throw new ConflictException(
        'Appointment cannot be rescheduled less than 24 hours before it starts',
      );
    }
    const startAt = this.parseInstant(input.startAt);
    const day = DateTime.fromJSDate(startAt, { zone: 'utc' }).setZone(
      this.timezone,
    );
    try {
      const updated = await this.appointmentsRepository.reschedule(
        id,
        actor.id,
        startAt,
        now,
        day.startOf('day').toUTC().toJSDate(),
        day.startOf('day').plus({ days: 1 }).toUTC().toJSDate(),
        (context) => {
          const ids = current.services.map((service) => service.serviceId);
          const { slots } = this.availableSlots(context, ids, day.toISODate()!);
          const slot = slots.find(
            (candidate) => Date.parse(candidate.startAt) === startAt.getTime(),
          );
          if (!slot) {
            throw new AppointmentSlotUnavailableError();
          }
          return new Date(slot.endAt);
        },
      );
      await this.recordActivity({
        userId: actor.id,
        action: 'reschedule',
        entity: 'appointment',
        entityId: String(id),
        metadata: { startAt: updated.startAt.toISOString() },
      });
      return this.toResponse(updated);
    } catch (error) {
      this.mapRepositoryError(error);
    }
  }

  async cancel(id: number, actor: AuthenticatedUser) {
    const appointment = await this.appointmentsRepository.findVisibleById(
      id,
      actor,
    );
    if (!appointment) {
      throw new NotFoundException('Appointment not found');
    }
    const now = this.now();
    if (
      appointment.status === AppointmentStatus.COMPLETED ||
      appointment.status === AppointmentStatus.CANCELLED
    ) {
      throw new ConflictException('Appointment cannot be cancelled');
    }
    if (actor.role === UserRole.USER) {
      if (
        appointment.patientId !== actor.id ||
        appointment.startAt.getTime() - now.getTime() <
          APPOINTMENT_RESCHEDULE_MIN_NOTICE_MS
      ) {
        throw new ConflictException(
          'Patients must cancel at least 24 hours before the appointment',
        );
      }
    } else if (
      actor.role === UserRole.STAFF &&
      appointment.doctor.userId !== actor.id
    ) {
      throw new NotFoundException('Appointment not found');
    }

    let updated: AppointmentRelations;
    try {
      updated = await this.appointmentsRepository.updateStatus(
        id,
        appointment.status,
        AppointmentStatus.CANCELLED,
      );
    } catch (error) {
      this.mapRepositoryError(error);
    }
    await this.recordActivity({
      userId: actor.id,
      action: 'cancel',
      entity: 'appointment',
      entityId: String(id),
      metadata: {},
    });
    return this.toResponse(updated);
  }

  async changeStatus(
    id: number,
    input: AppointmentStatusDto,
    actor: AuthenticatedUser,
  ) {
    const appointment = await this.appointmentsRepository.findVisibleById(
      id,
      actor,
    );
    if (!appointment) {
      throw new NotFoundException('Appointment not found');
    }
    if (
      actor.role !== UserRole.ADMIN &&
      (actor.role !== UserRole.STAFF || appointment.doctor.userId !== actor.id)
    ) {
      throw new NotFoundException('Appointment not found');
    }
    const now = this.now();
    const validTransition =
      (appointment.status === 'PENDING' && input.status === 'CONFIRMED') ||
      (appointment.status === 'CONFIRMED' &&
        input.status === 'COMPLETED' &&
        appointment.startAt.getTime() <= now.getTime());
    if (!validTransition) {
      throw new ConflictException(
        'Appointment status transition is not allowed',
      );
    }
    let updated: AppointmentRelations;
    try {
      updated = await this.appointmentsRepository.updateStatus(
        id,
        appointment.status,
        input.status,
      );
    } catch (error) {
      this.mapRepositoryError(error);
    }
    await this.recordActivity({
      userId: actor.id,
      action: 'status',
      entity: 'appointment',
      entityId: String(id),
      metadata: { from: appointment.status, to: input.status },
    });
    return this.toResponse(updated);
  }

  private availableSlots(
    context: BookingContext,
    serviceIds: number[],
    date: string,
  ) {
    if (
      context.services.length !== new Set(serviceIds).size ||
      serviceIds.some((id) => !context.offeredServiceIds.includes(id))
    ) {
      throw new AppointmentServicesInvalidError();
    }
    const services = serviceIds.map((id) =>
      context.services.find((service) => service.id === id)!,
    );
    const durationMinutes = services.reduce(
      (total, service) => total + service.durationMinutes,
      0,
    );
    const slots = this.slotCalculator.calculate({
      date,
      timezone: this.timezone,
      durationMinutes,
      periods: context.schedule.map((period) => ({
        dayOfWeek: period.dayOfWeek,
        startTime: period.startTime,
        endTime: period.endTime,
      })),
      leaves: context.leaves.map((leave) => ({
        startDate: leave.startDate,
        endDate: leave.endDate,
      })),
      appointments: context.appointments.map((appointment) => ({
        startAt: appointment.startAt,
        endAt: appointment.endAt,
        status: appointment.status,
      })),
    });
    return { services, durationMinutes, slots };
  }

  private parseInstant(value: string): Date {
    const parsed = DateTime.fromISO(value, { setZone: true });
    if (!parsed.isValid) {
      throw new BadRequestException('Invalid appointment startAt');
    }
    return parsed.toUTC().toJSDate();
  }

  private async recordActivity(
    entry: Parameters<ActivityLogger['record']>[0],
  ): Promise<void> {
    try {
      await this.activityLogger.record(entry);
    } catch (error) {
      this.logger.error(
        'Failed to record appointment activity',
        error instanceof Error ? error.stack : undefined,
      );
    }
  }

  private mapRepositoryError(error: unknown): never {
    if (error instanceof AppointmentDoctorNotFoundError) {
      throw new NotFoundException('Doctor not found');
    }
    if (error instanceof AppointmentServicesInvalidError) {
      throw new BadRequestException(
        'Selected services are invalid or not offered by this doctor',
      );
    }
    if (error instanceof AppointmentSlotUnavailableError) {
      throw new ConflictException(
        'Requested appointment slot is not available',
      );
    }
    if (error instanceof AppointmentTransitionError) {
      throw new ConflictException(
        'Appointment state changed or transition is not allowed',
      );
    }
    throw error;
  }

  private toResponse(appointment: AppointmentRelations) {
    const invoice = appointment.invoice;
    return {
      id: appointment.id,
      patientId: appointment.patientId,
      doctorId: appointment.doctorId,
      patient: appointment.patient
        ? { id: appointment.patient.id, name: appointment.patient.name }
        : undefined,
      doctor: appointment.doctor
        ? {
            id: appointment.doctor.id,
            name: appointment.doctor.user?.name,
            specialty: appointment.doctor.specialty,
          }
        : undefined,
      startAt: appointment.startAt.toISOString(),
      endAt: appointment.endAt.toISOString(),
      status: appointment.status,
      services: appointment.services.map((item) => ({
        serviceId: item.serviceId,
        name: item.service?.name,
        price: Number(item.price),
      })),
      invoice: invoice
        ? {
            id: invoice.id,
            subtotal: Number(invoice.subtotal),
            discount: Number(invoice.discount),
            fees: Number(invoice.fees),
            total: Number(invoice.total),
          }
        : undefined,
    };
  }
}
