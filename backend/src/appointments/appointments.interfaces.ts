import type { PaginatedResult } from '../common/pagination.js';
import type { Appointment } from '../database/entities/appointment.entity.js';
import type { AppointmentService } from '../database/entities/appointment-service.entity.js';
import type { Invoice } from '../database/entities/invoice.entity.js';
import type { Leave } from '../database/entities/leave.entity.js';
import type { Schedule } from '../database/entities/schedule.entity.js';
import type { Service } from '../database/entities/service.entity.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import type { AppointmentQueryDto } from './dto/appointment-query.dto.js';
import type { InvoiceAmounts } from './invoice-calculator.js';

export interface BookingContext {
  services: Service[];
  offeredServiceIds: number[];
  schedule: Schedule[];
  leaves: Leave[];
  appointments: Appointment[];
}

export interface BookingWrite {
  endAt: Date;
  invoice: InvoiceAmounts;
}

export interface AppointmentRelations extends Appointment {
  services: AppointmentService[];
  invoice: Invoice | null;
}

export interface AppointmentsRepository {
  quoteContext(
    doctorId: number,
    serviceIds: number[],
  ): Promise<{
    doctorExists: boolean;
    services: Service[];
    offeredServiceIds: number[];
  }>;
  createBooking(
    patientId: number,
    doctorId: number,
    serviceIds: number[],
    startAt: Date,
    dayStart: Date,
    dayEnd: Date,
    buildWrite: (context: BookingContext) => BookingWrite,
  ): Promise<AppointmentRelations>;
  findVisibleById(
    id: number,
    actor: AuthenticatedUser,
  ): Promise<AppointmentRelations | null>;
  findAll(
    query: AppointmentQueryDto,
    actor: AuthenticatedUser,
  ): Promise<PaginatedResult<AppointmentRelations>>;
  findVisibleInvoice(
    id: number,
    actor: AuthenticatedUser,
  ): Promise<Invoice | null>;
  reschedule(
    id: number,
    patientId: number,
    startAt: Date,
    now: Date,
    dayStart: Date,
    dayEnd: Date,
    buildEndAt: (context: BookingContext) => Date,
  ): Promise<AppointmentRelations>;
  updateStatus(
    id: number,
    expectedStatus: Appointment['status'],
    status: Appointment['status'],
  ): Promise<AppointmentRelations>;
}

export interface ActivityLogRecord {
  userId: number;
  action: 'create' | 'reschedule' | 'cancel' | 'status';
  entity: 'appointment';
  entityId: string;
  metadata: Record<string, unknown>;
}

export interface ActivityLogger {
  record(entry: ActivityLogRecord): Promise<void>;
  findAll(query: ActivityLogQueryDto): Promise<PaginatedResult<unknown>>;
}

export class AppointmentDoctorNotFoundError extends Error {
  constructor() {
    super('Doctor not found');
    this.name = 'AppointmentDoctorNotFoundError';
  }
}

export class AppointmentServicesInvalidError extends Error {
  constructor() {
    super('Selected services are invalid or not offered by this doctor');
    this.name = 'AppointmentServicesInvalidError';
  }
}

export class AppointmentSlotUnavailableError extends Error {
  constructor() {
    super('Requested appointment slot is not available');
    this.name = 'AppointmentSlotUnavailableError';
  }
}

export class AppointmentTransitionError extends Error {
  constructor() {
    super('Appointment state changed or transition is not allowed');
    this.name = 'AppointmentTransitionError';
  }
}

export interface ActivityLogQueryDto {
  page: number;
  limit: number;
  action?: string;
  userId?: number;
  dateFrom?: string;
  dateTo?: string;
}
