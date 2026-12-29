import type { Leave } from '../database/entities/leave.entity.js';
import type { Schedule } from '../database/entities/schedule.entity.js';
import type { Appointment } from '../database/entities/appointment.entity.js';
import type { Service } from '../database/entities/service.entity.js';

export interface SchedulePeriodInput {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
}

export interface DoctorSchedulingRepository {
  findServices(ids: number[]): Promise<Service[]>;
  findOfferedServiceIds(doctorId: number): Promise<number[]>;
  findSchedule(doctorId: number): Promise<Schedule[]>;
  replaceSchedule(
    doctorId: number,
    periods: SchedulePeriodInput[],
  ): Promise<Schedule[]>;
  findLeaves(doctorId: number): Promise<Leave[]>;
  findLeaveById(doctorId: number, leaveId: number): Promise<Leave | null>;
  findOverlappingLeave(
    doctorId: number,
    startDate: string,
    endDate: string,
  ): Promise<Leave | null>;
  createLeave(
    doctorId: number,
    startDate: string,
    endDate: string,
    startAt: Date,
    endAt: Date,
  ): Promise<Leave>;
  deleteLeave(doctorId: number, leaveId: number): Promise<boolean>;
  findAppointmentsOnDate(
    doctorId: number,
    startAt: Date,
    endAt: Date,
  ): Promise<Appointment[]>;
  countAppointmentsInPeriod(
    doctorId: number,
    startAt: Date,
    endAt: Date,
  ): Promise<number>;
}

export class LeaveOverlapError extends Error {
  constructor() {
    super('Leave overlaps another leave');
    this.name = 'LeaveOverlapError';
  }
}

export class LeaveAppointmentsConflictError extends Error {
  constructor(public readonly count: number) {
    super(`Leave overlaps ${count} non-cancelled appointment(s)`);
    this.name = 'LeaveAppointmentsConflictError';
  }
}
