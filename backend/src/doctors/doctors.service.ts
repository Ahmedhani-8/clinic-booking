import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { PaginatedResult } from '../common/pagination.js';
import type { PasswordHasher } from '../auth/auth.interfaces.js';
import { PASSWORD_HASHER } from '../auth/auth.tokens.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import type { Doctor } from '../database/entities/doctor.entity.js';
import { UserRole } from '../database/entities/user.entity.js';
import type { CreateDoctorDto } from './dto/create-doctor.dto.js';
import type { DoctorsQueryDto } from './dto/doctors-query.dto.js';
import type { UpdateDoctorDto } from './dto/update-doctor.dto.js';
import {
  DoctorHasAppointmentsError,
  DoctorServiceIdsNotFoundError,
} from './doctors.interfaces.js';
import type {
  DoctorsRepository,
  UpdateDoctorInput,
} from './doctors.interfaces.js';
import { DOCTORS_REPOSITORY } from './doctors.tokens.js';

export interface DoctorResponse {
  id: number;
  userId: number;
  name: string;
  email?: string;
  specialty: string;
  serviceIds: number[];
}

const toDoctorResponse = (
  doctor: Doctor,
  includeEmail: boolean,
): DoctorResponse => ({
  id: doctor.id,
  userId: doctor.userId,
  name: doctor.user.name,
  ...(includeEmail ? { email: doctor.user.email } : {}),
  specialty: doctor.specialty,
  serviceIds: (doctor.services ?? []).map(
    (doctorService) => doctorService.serviceId,
  ),
});

const includeDoctorEmail = (user: AuthenticatedUser) =>
  user.role !== UserRole.USER;

@Injectable()
export class DoctorsService {
  constructor(
    @Inject(DOCTORS_REPOSITORY)
    private readonly doctorsRepository: DoctorsRepository,
    @Inject(PASSWORD_HASHER)
    private readonly passwordHasher: PasswordHasher,
  ) {}

  async findAll(
    query: DoctorsQueryDto,
    user: AuthenticatedUser,
  ): Promise<PaginatedResult<DoctorResponse>> {
    const result = await this.doctorsRepository.findAll(query);
    return {
      ...result,
      data: result.data.map((doctor) =>
        toDoctorResponse(doctor, includeDoctorEmail(user)),
      ),
    };
  }

  async findById(id: number, user: AuthenticatedUser): Promise<DoctorResponse> {
    const doctor = await this.doctorsRepository.findById(id);
    if (!doctor) {
      throw new NotFoundException('Doctor not found');
    }
    return toDoctorResponse(doctor, includeDoctorEmail(user));
  }

  async findMine(user: AuthenticatedUser): Promise<DoctorResponse> {
    const doctor = await this.doctorsRepository.findByUserId(user.id);
    if (!doctor) {
      throw new NotFoundException('Doctor profile not found');
    }
    return toDoctorResponse(doctor, true);
  }

  async create(input: CreateDoctorDto): Promise<DoctorResponse> {
    try {
      const doctor = await this.doctorsRepository.create({
        name: input.name.trim(),
        email: input.email.trim().toLowerCase(),
        passwordHash: await this.passwordHasher.hash(input.password),
        specialty: input.specialty.trim(),
        serviceIds: input.serviceIds,
      });
      return toDoctorResponse(doctor, true);
    } catch (error) {
      if (error instanceof DoctorServiceIdsNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  async update(id: number, input: UpdateDoctorDto): Promise<DoctorResponse> {
    try {
      const update: UpdateDoctorInput = {};
      if (input.name !== undefined) {
        update.name = input.name.trim();
      }
      if (input.specialty !== undefined) {
        update.specialty = input.specialty.trim();
      }
      if (input.serviceIds !== undefined) {
        update.serviceIds = input.serviceIds;
      }
      const doctor = await this.doctorsRepository.update(id, update);
      if (!doctor) {
        throw new NotFoundException('Doctor not found');
      }
      return toDoctorResponse(doctor, true);
    } catch (error) {
      if (error instanceof DoctorServiceIdsNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  async delete(id: number): Promise<void> {
    try {
      if (!(await this.doctorsRepository.delete(id))) {
        throw new NotFoundException('Doctor not found');
      }
    } catch (error) {
      if (error instanceof DoctorHasAppointmentsError) {
        throw new ConflictException(
          'A doctor with appointments cannot be deleted',
        );
      }
      throw error;
    }
  }
}
