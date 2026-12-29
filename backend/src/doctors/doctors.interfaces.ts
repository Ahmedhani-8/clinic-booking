import type { Doctor } from '../database/entities/doctor.entity.js';
import type { PaginatedResult } from '../common/pagination.js';
import type { DoctorsQueryDto } from './dto/doctors-query.dto.js';

export interface CreateDoctorInput {
  name: string;
  email: string;
  passwordHash: string;
  specialty: string;
  serviceIds: number[];
}

export interface UpdateDoctorInput {
  name?: string;
  specialty?: string;
  serviceIds?: number[];
}

export interface DoctorsRepository {
  findAll(query: DoctorsQueryDto): Promise<PaginatedResult<Doctor>>;
  findById(id: number): Promise<Doctor | null>;
  findByUserId(userId: number): Promise<Doctor | null>;
  create(input: CreateDoctorInput): Promise<Doctor>;
  update(id: number, input: UpdateDoctorInput): Promise<Doctor | null>;
  delete(id: number): Promise<boolean>;
}

export class DoctorHasAppointmentsError extends Error {
  constructor() {
    super('Doctor has appointments');
    this.name = 'DoctorHasAppointmentsError';
  }
}

export class DoctorServiceIdsNotFoundError extends Error {
  constructor() {
    super('One or more services were not found');
    this.name = 'DoctorServiceIdsNotFoundError';
  }
}
