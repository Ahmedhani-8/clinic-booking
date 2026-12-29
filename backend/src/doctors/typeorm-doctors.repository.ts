import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { paginatedResult } from '../common/pagination.js';
import { Appointment } from '../database/entities/appointment.entity.js';
import { Doctor } from '../database/entities/doctor.entity.js';
import { DoctorService } from '../database/entities/doctor-service.entity.js';
import { Leave } from '../database/entities/leave.entity.js';
import { Schedule } from '../database/entities/schedule.entity.js';
import { Service } from '../database/entities/service.entity.js';
import { User, UserRole } from '../database/entities/user.entity.js';
import type {
  CreateDoctorInput,
  DoctorsRepository,
  UpdateDoctorInput,
} from './doctors.interfaces.js';
import {
  DoctorHasAppointmentsError,
  DoctorServiceIdsNotFoundError,
} from './doctors.interfaces.js';
import type {
  DoctorSortField,
  DoctorsQueryDto,
} from './dto/doctors-query.dto.js';

const DOCTOR_SORT_COLUMNS: Record<DoctorSortField, string> = {
  id: 'doctor.id',
  name: 'user.name',
  specialty: 'doctor.specialty',
} as const;

@Injectable()
export class TypeOrmDoctorsRepository implements DoctorsRepository {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async findAll(query: DoctorsQueryDto) {
    const builder = this.dataSource
      .getRepository(Doctor)
      .createQueryBuilder('doctor')
      .leftJoinAndSelect('doctor.user', 'user')
      .leftJoinAndSelect('doctor.services', 'doctorService')
      .leftJoinAndSelect('doctorService.service', 'service')
      .distinct(true);

    if (query.search) {
      builder.andWhere(
        '(user.name ILIKE :search OR doctor.specialty ILIKE :search)',
        { search: `%${query.search}%` },
      );
    }
    if (query.specialty) {
      builder.andWhere('doctor.specialty ILIKE :specialty', {
        specialty: `%${query.specialty}%`,
      });
    }
    if (query.serviceId !== undefined) {
      builder.andWhere(
        `EXISTS (
          SELECT 1 FROM doctor_services matching_service
          WHERE matching_service."doctorId" = doctor.id
          AND matching_service."serviceId" = :serviceId
        )`,
        { serviceId: query.serviceId },
      );
    }

    const [data, total] = await builder
      .orderBy(DOCTOR_SORT_COLUMNS[query.sortBy], query.sortOrder)
      .skip((query.page - 1) * query.limit)
      .take(query.limit)
      .getManyAndCount();

    return paginatedResult(query, data, total);
  }

  findById(id: number): Promise<Doctor | null> {
    return this.dataSource.getRepository(Doctor).findOne({
      where: { id },
      relations: { user: true, services: { service: true } },
    });
  }

  findByUserId(userId: number): Promise<Doctor | null> {
    return this.dataSource.getRepository(Doctor).findOne({
      where: { userId },
      relations: { user: true, services: { service: true } },
    });
  }

  create(input: CreateDoctorInput): Promise<Doctor> {
    return this.dataSource.transaction(async (manager) => {
      const users = manager.getRepository(User);
      const doctors = manager.getRepository(Doctor);
      const services = manager.getRepository(Service);
      const doctorServices = manager.getRepository(DoctorService);

      await this.assertServicesExist(services, input.serviceIds);
      const user = await users.save(
        users.create({
          name: input.name,
          email: input.email,
          passwordHash: input.passwordHash,
          role: UserRole.STAFF,
        }),
      );
      const doctor = await doctors.save(
        doctors.create({ userId: user.id, specialty: input.specialty }),
      );
      await doctorServices.save(
        input.serviceIds.map((serviceId) =>
          doctorServices.create({ doctorId: doctor.id, serviceId }),
        ),
      );

      return doctors.findOneOrFail({
        where: { id: doctor.id },
        relations: { user: true, services: { service: true } },
      });
    });
  }

  update(id: number, input: UpdateDoctorInput): Promise<Doctor | null> {
    return this.dataSource.transaction(async (manager) => {
      const doctors = manager.getRepository(Doctor);
      const doctorServices = manager.getRepository(DoctorService);
      const services = manager.getRepository(Service);
      const doctor = await doctors.findOne({
        where: { id },
        relations: { user: true },
      });
      if (!doctor) {
        return null;
      }

      if (input.serviceIds !== undefined) {
        await this.assertServicesExist(services, input.serviceIds);
        await doctorServices.delete({ doctorId: id });
        if (input.serviceIds.length > 0) {
          await doctorServices.save(
            input.serviceIds.map((serviceId) =>
              doctorServices.create({ doctorId: id, serviceId }),
            ),
          );
        }
      }
      if (input.name !== undefined) {
        doctor.user.name = input.name;
        await manager.getRepository(User).save(doctor.user);
      }
      if (input.specialty !== undefined) {
        doctor.specialty = input.specialty;
      }
      await doctors.save(doctor);

      return doctors.findOne({
        where: { id },
        relations: { user: true, services: { service: true } },
      });
    });
  }

  delete(id: number): Promise<boolean> {
    return this.dataSource.transaction(async (manager) => {
      const doctors = manager.getRepository(Doctor);
      const doctor = await doctors.findOne({ where: { id } });
      if (!doctor) {
        return false;
      }

      const appointments = manager.getRepository(Appointment);
      if ((await appointments.count({ where: { doctorId: id } })) > 0) {
        throw new DoctorHasAppointmentsError();
      }

      await manager.getRepository(DoctorService).delete({ doctorId: id });
      await manager.getRepository(Schedule).delete({ doctorId: id });
      await manager.getRepository(Leave).delete({ doctorId: id });
      await doctors.delete(id);
      await manager.getRepository(User).delete(doctor.userId);
      return true;
    });
  }

  private async assertServicesExist(
    services: Repository<Service>,
    serviceIds: number[],
  ): Promise<void> {
    const found = await services.findBy({ id: In(serviceIds) });
    if (found.length !== new Set(serviceIds).size) {
      throw new DoctorServiceIdsNotFoundError();
    }
  }
}
