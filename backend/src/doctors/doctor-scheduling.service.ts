import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DateTime } from 'luxon';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { UserRole } from '../database/entities/user.entity.js';
import type { Doctor } from '../database/entities/doctor.entity.js';
import type { DoctorsRepository } from './doctors.interfaces.js';
import { DOCTORS_REPOSITORY } from './doctors.tokens.js';
import type { ReplaceScheduleDto } from './dto/replace-schedule.dto.js';
import type { CreateLeaveDto } from './dto/create-leave.dto.js';
import type { SlotsQueryDto } from './dto/slots-query.dto.js';
import type { DoctorSchedulingRepository } from './scheduling.interfaces.js';
import {
  LeaveAppointmentsConflictError,
  LeaveOverlapError,
} from './scheduling.interfaces.js';
import { DOCTOR_SCHEDULING_REPOSITORY } from './doctors.tokens.js';
import { SlotCalculator } from './slot-calculator.js';
import { SLOT_CLOCK } from './slot-calculator.js';

@Injectable()
export class DoctorSchedulingService {
  private readonly timezone: string;

  constructor(
    @Inject(DOCTORS_REPOSITORY)
    private readonly doctorsRepository: DoctorsRepository,
    @Inject(DOCTOR_SCHEDULING_REPOSITORY)
    private readonly schedulingRepository: DoctorSchedulingRepository,
    private readonly slotCalculator: SlotCalculator,
    @Inject(SLOT_CLOCK) private readonly now: () => Date,
    configService: ConfigService,
  ) {
    this.timezone =
      configService.get<string>('CLINIC_TIMEZONE') ?? 'Asia/Hebron';
  }

  async getSchedule(doctorId: number) {
    await this.requireDoctor(doctorId);
    return this.schedulingRepository.findSchedule(doctorId);
  }

  async replaceSchedule(
    doctorId: number,
    actor: AuthenticatedUser,
    input: ReplaceScheduleDto,
  ) {
    const doctor = await this.requireDoctor(doctorId);
    await this.requireAdminOrOwner(doctor, actor);
    this.assertNoOverlappingPeriods(input.periods);
    for (const period of input.periods) {
      if (period.startTime >= period.endTime) {
        throw new BadRequestException(
          'Schedule period endTime must be after startTime',
        );
      }
    }
    return this.schedulingRepository.replaceSchedule(doctorId, input.periods);
  }

  async getLeaves(doctorId: number, actor: AuthenticatedUser) {
    const doctor = await this.requireDoctor(doctorId);
    await this.requireAdminOrOwner(doctor, actor);
    return this.schedulingRepository.findLeaves(doctorId);
  }

  async createLeave(
    doctorId: number,
    actor: AuthenticatedUser,
    input: CreateLeaveDto,
  ) {
    const doctor = await this.requireDoctor(doctorId);
    await this.requireAdminOrOwner(doctor, actor);

    const start = DateTime.fromISO(input.startDate, { zone: this.timezone });
    const end = DateTime.fromISO(input.endDate, { zone: this.timezone });
    if (!start.isValid || !end.isValid) {
      throw new BadRequestException('Invalid leave date');
    }
    if (end.toMillis() < start.toMillis()) {
      throw new BadRequestException(
        'Leave endDate must be on or after startDate',
      );
    }

    const today = DateTime.fromJSDate(this.now())
      .setZone(this.timezone)
      .startOf('day');
    if (start.startOf('day').toMillis() < today.toMillis()) {
      throw new BadRequestException('Leave dates must not be in the past');
    }

    try {
      return await this.schedulingRepository.createLeave(
        doctorId,
        input.startDate,
        input.endDate,
        start.startOf('day').toUTC().toJSDate(),
        end.plus({ days: 1 }).startOf('day').toUTC().toJSDate(),
      );
    } catch (error) {
      if (error instanceof LeaveOverlapError) {
        throw new ConflictException('Leave overlaps another leave');
      }
      if (error instanceof LeaveAppointmentsConflictError) {
        throw new ConflictException(
          `${error.count} non-cancelled appointment(s) exist in the leave period`,
        );
      }
      throw error;
    }
  }

  async deleteLeave(
    doctorId: number,
    leaveId: number,
    actor: AuthenticatedUser,
  ): Promise<void> {
    const doctor = await this.requireDoctor(doctorId);
    await this.requireAdminOrOwner(doctor, actor);
    const leave = await this.schedulingRepository.findLeaveById(
      doctorId,
      leaveId,
    );
    if (!leave) {
      throw new NotFoundException('Leave not found');
    }
    await this.schedulingRepository.deleteLeave(doctorId, leaveId);
  }

  async getSlots(doctorId: number, query: SlotsQueryDto) {
    await this.requireDoctor(doctorId);
    const date = DateTime.fromISO(query.date, { zone: this.timezone }).startOf(
      'day',
    );
    if (!date.isValid) {
      throw new BadRequestException('Invalid date');
    }
    const today = DateTime.fromJSDate(this.now())
      .setZone(this.timezone)
      .startOf('day');
    const latest = today.plus({ days: 60 }).startOf('day');
    if (
      date.toMillis() < today.toMillis() ||
      date.toMillis() > latest.toMillis()
    ) {
      throw new BadRequestException(
        'Date must be from today up to 60 days ahead',
      );
    }

    const [services, offeredIds, periods, leaves] = await Promise.all([
      this.schedulingRepository.findServices(query.serviceIds),
      this.schedulingRepository.findOfferedServiceIds(doctorId),
      this.schedulingRepository.findSchedule(doctorId),
      this.schedulingRepository.findLeaves(doctorId),
    ]);
    if (services.length !== new Set(query.serviceIds).size) {
      throw new BadRequestException(
        'One or more selected services do not exist',
      );
    }
    if (query.serviceIds.some((id) => !offeredIds.includes(id))) {
      throw new BadRequestException(
        'Doctor does not offer one or more selected services',
      );
    }

    const durationMinutes = services.reduce(
      (total, service) => total + service.durationMinutes,
      0,
    );
    const dayStart = date.toUTC().toJSDate();
    const dayEnd = date.plus({ days: 1 }).toUTC().toJSDate();
    const appointments = await this.schedulingRepository.findAppointmentsOnDate(
      doctorId,
      dayStart,
      dayEnd,
    );
    const slots = this.slotCalculator.calculate({
      date: query.date,
      timezone: this.timezone,
      durationMinutes,
      periods: periods.map((period) => ({
        dayOfWeek: period.dayOfWeek,
        startTime: period.startTime,
        endTime: period.endTime,
      })),
      leaves: leaves.map((leave) => ({
        startDate: leave.startDate,
        endDate: leave.endDate,
      })),
      appointments: appointments.map((appointment) => ({
        startAt: appointment.startAt,
        endAt: appointment.endAt,
        status: appointment.status,
      })),
    });

    return {
      date: query.date,
      timezone: this.timezone,
      durationMinutes,
      slots,
    };
  }

  private async requireDoctor(doctorId: number): Promise<Doctor> {
    const doctor = await this.doctorsRepository.findById(doctorId);
    if (!doctor) {
      throw new NotFoundException('Doctor not found');
    }
    return doctor;
  }

  private async requireAdminOrOwner(
    doctor: Doctor,
    actor: AuthenticatedUser,
  ): Promise<void> {
    if (
      actor.role !== UserRole.ADMIN &&
      !(actor.role === UserRole.STAFF && doctor.userId === actor.id)
    ) {
      throw new ForbiddenException(
        'Only the doctor owner or an administrator can modify this doctor',
      );
    }
  }

  private assertNoOverlappingPeriods(
    periods: ReplaceScheduleDto['periods'],
  ): void {
    const byDay = new Map<number, ReplaceScheduleDto['periods']>();
    for (const period of periods) {
      const dayPeriods = byDay.get(period.dayOfWeek) ?? [];
      dayPeriods.push(period);
      byDay.set(period.dayOfWeek, dayPeriods);
    }
    for (const dayPeriods of byDay.values()) {
      dayPeriods.sort((a, b) => a.startTime.localeCompare(b.startTime));
      for (let index = 1; index < dayPeriods.length; index += 1) {
        if (dayPeriods[index].startTime < dayPeriods[index - 1].endTime) {
          throw new BadRequestException(
            'Schedule periods overlap on the same day',
          );
        }
      }
    }
  }
}
