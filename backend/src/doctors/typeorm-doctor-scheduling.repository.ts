import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, In } from 'typeorm';
import {
  Appointment,
  AppointmentStatus,
} from '../database/entities/appointment.entity.js';
import { Doctor } from '../database/entities/doctor.entity.js';
import { DoctorService } from '../database/entities/doctor-service.entity.js';
import { Leave } from '../database/entities/leave.entity.js';
import { Schedule } from '../database/entities/schedule.entity.js';
import { Service } from '../database/entities/service.entity.js';
import type {
  DoctorSchedulingRepository,
  SchedulePeriodInput,
} from './scheduling.interfaces.js';
import {
  LeaveAppointmentsConflictError,
  LeaveOverlapError,
} from './scheduling.interfaces.js';

@Injectable()
export class TypeOrmDoctorSchedulingRepository implements DoctorSchedulingRepository {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  findServices(ids: number[]): Promise<Service[]> {
    return this.dataSource.getRepository(Service).findBy({ id: In(ids) });
  }

  async findOfferedServiceIds(doctorId: number): Promise<number[]> {
    const links = await this.dataSource
      .getRepository(DoctorService)
      .findBy({ doctorId });
    return links.map((link) => link.serviceId);
  }

  findSchedule(doctorId: number): Promise<Schedule[]> {
    return this.dataSource.getRepository(Schedule).find({
      where: { doctorId },
      order: { dayOfWeek: 'ASC', startTime: 'ASC' },
    });
  }

  replaceSchedule(
    doctorId: number,
    periods: SchedulePeriodInput[],
  ): Promise<Schedule[]> {
    return this.dataSource.transaction(async (manager) => {
      const doctor = await manager.getRepository(Doctor).findOne({
        where: { id: doctorId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!doctor) {
        throw new NotFoundException('Doctor not found');
      }
      const schedules = manager.getRepository(Schedule);
      await schedules.delete({ doctorId });
      if (periods.length === 0) {
        return [];
      }
      await schedules.save(
        periods.map((period) => schedules.create({ doctorId, ...period })),
      );
      return schedules.find({
        where: { doctorId },
        order: { dayOfWeek: 'ASC', startTime: 'ASC' },
      });
    });
  }

  findLeaves(doctorId: number): Promise<Leave[]> {
    return this.dataSource
      .getRepository(Leave)
      .find({ where: { doctorId }, order: { startDate: 'ASC' } });
  }

  findLeaveById(doctorId: number, leaveId: number): Promise<Leave | null> {
    return this.dataSource
      .getRepository(Leave)
      .findOne({ where: { id: leaveId, doctorId } });
  }

  findOverlappingLeave(
    doctorId: number,
    startDate: string,
    endDate: string,
  ): Promise<Leave | null> {
    return this.dataSource
      .getRepository(Leave)
      .createQueryBuilder('leave')
      .where('leave.doctorId = :doctorId', { doctorId })
      .andWhere('leave.startDate <= :endDate', { endDate })
      .andWhere('leave.endDate >= :startDate', { startDate })
      .getOne();
  }

  async createLeave(
    doctorId: number,
    startDate: string,
    endDate: string,
    startAt: Date,
    endAt: Date,
  ): Promise<Leave> {
    return this.dataSource.transaction(async (manager) => {
      const doctor = await manager.getRepository(Doctor).findOne({
        where: { id: doctorId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!doctor) {
        throw new NotFoundException('Doctor not found');
      }
      const leaves = manager.getRepository(Leave);
      const overlap = await leaves
        .createQueryBuilder('leave')
        .where('leave.doctorId = :doctorId', { doctorId })
        .andWhere('leave.startDate <= :endDate', { endDate })
        .andWhere('leave.endDate >= :startDate', { startDate })
        .getOne();
      if (overlap) {
        throw new LeaveOverlapError();
      }

      const appointments = manager.getRepository(Appointment);
      const count = await appointments
        .createQueryBuilder('appointment')
        .where('appointment.doctorId = :doctorId', { doctorId })
        .andWhere('appointment.status != :cancelled', {
          cancelled: AppointmentStatus.CANCELLED,
        })
        .andWhere('appointment.startAt < :endAt', { endAt })
        .andWhere('appointment.endAt > :startAt', { startAt })
        .getCount();
      if (count > 0) {
        throw new LeaveAppointmentsConflictError(count);
      }

      return leaves.save(leaves.create({ doctorId, startDate, endDate }));
    });
  }

  async deleteLeave(doctorId: number, leaveId: number): Promise<boolean> {
    const result = await this.dataSource
      .getRepository(Leave)
      .delete({ id: leaveId, doctorId });
    return (result.affected ?? 0) > 0;
  }

  findAppointmentsOnDate(
    doctorId: number,
    startAt: Date,
    endAt: Date,
  ): Promise<Appointment[]> {
    return this.dataSource
      .getRepository(Appointment)
      .createQueryBuilder('appointment')
      .where('appointment.doctorId = :doctorId', { doctorId })
      .andWhere('appointment.status != :cancelled', {
        cancelled: AppointmentStatus.CANCELLED,
      })
      .andWhere('appointment.startAt < :endAt', { endAt })
      .andWhere('appointment.endAt > :startAt', { startAt })
      .getMany();
  }

  countAppointmentsInPeriod(
    doctorId: number,
    startAt: Date,
    endAt: Date,
  ): Promise<number> {
    return this.dataSource
      .getRepository(Appointment)
      .createQueryBuilder('appointment')
      .where('appointment.doctorId = :doctorId', { doctorId })
      .andWhere('appointment.status != :cancelled', {
        cancelled: AppointmentStatus.CANCELLED,
      })
      .andWhere('appointment.startAt < :endAt', { endAt })
      .andWhere('appointment.endAt > :startAt', { startAt })
      .getCount();
  }
}
