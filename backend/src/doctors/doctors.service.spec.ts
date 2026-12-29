import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { UserRole } from '../database/entities/user.entity.js';
import { DoctorsQueryDto } from './dto/doctors-query.dto.js';
import {
  DoctorHasAppointmentsError,
  DoctorServiceIdsNotFoundError,
} from './doctors.interfaces.js';
import type { DoctorsRepository } from './doctors.interfaces.js';
import { DOCTORS_REPOSITORY } from './doctors.tokens.js';
import { DoctorsService } from './doctors.service.js';
import { PASSWORD_HASHER } from '../auth/auth.tokens.js';
import type { PasswordHasher } from '../auth/auth.interfaces.js';
import { Doctor } from '../database/entities/doctor.entity.js';

class FakeDoctorsRepository implements DoctorsRepository {
  readonly doctors: Doctor[] = [
    Object.assign(new Doctor(), {
      id: 1,
      userId: 2,
      specialty: 'Cardiology',
      user: { id: 2, name: 'Doctor', email: 'doctor@example.test' },
      services: [{ serviceId: 8 }],
    }),
  ];
  appointmentsExist = false;

  async findAll(query: DoctorsQueryDto) {
    return {
      data: this.doctors,
      meta: {
        page: query.page,
        limit: query.limit,
        total: this.doctors.length,
        totalPages: 1,
      },
    };
  }

  async findById(id: number) {
    return this.doctors.find((doctor) => doctor.id === id) ?? null;
  }

  async findByUserId(userId: number) {
    return this.doctors.find((doctor) => doctor.userId === userId) ?? null;
  }

  async create(input: Parameters<DoctorsRepository['create']>[0]) {
    const doctor = Object.assign(new Doctor(), {
      id: 2,
      userId: 3,
      specialty: input.specialty,
      user: { id: 3, name: input.name, email: input.email },
      services: input.serviceIds.map((serviceId) => ({ serviceId })),
    });
    this.doctors.push(doctor);
    return doctor;
  }

  async update(id: number, input: Parameters<DoctorsRepository['update']>[1]) {
    if (input.serviceIds?.includes(1000)) {
      throw new DoctorServiceIdsNotFoundError();
    }
    const doctor = await this.findById(id);
    if (!doctor) {
      return null;
    }
    if (input.name !== undefined) {
      doctor.user.name = input.name;
    }
    if (input.specialty !== undefined) {
      doctor.specialty = input.specialty;
    }
    if (input.serviceIds !== undefined) {
      doctor.services = input.serviceIds.map((serviceId) => ({ serviceId }));
    }
    return doctor;
  }

  async delete(id: number) {
    if (this.appointmentsExist) {
      throw new DoctorHasAppointmentsError();
    }
    const index = this.doctors.findIndex((doctor) => doctor.id === id);
    if (index < 0) {
      return false;
    }
    this.doctors.splice(index, 1);
    return true;
  }
}

describe('DoctorsService', () => {
  let service: DoctorsService;
  let repository: FakeDoctorsRepository;
  let passwordHasher: PasswordHasher;
  let hashPassword: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    repository = new FakeDoctorsRepository();
    hashPassword = vi.fn().mockResolvedValue('hashed-password');
    passwordHasher = {
      hash: hashPassword,
      verify: vi.fn(),
    };
    const module = await Test.createTestingModule({
      providers: [
        DoctorsService,
        { provide: DOCTORS_REPOSITORY, useValue: repository },
        { provide: PASSWORD_HASHER, useValue: passwordHasher },
      ],
    }).compile();
    service = module.get(DoctorsService);
  });

  it('creates STAFF doctors with hashed credentials', async () => {
    const doctor = await service.create({
      name: ' New Doctor ',
      email: ' NEW@EXAMPLE.TEST ',
      password: 'password-123',
      specialty: 'Dermatology',
      serviceIds: [8],
    });

    expect(hashPassword).toHaveBeenCalledWith('password-123');
    expect(doctor).toMatchObject({
      name: 'New Doctor',
      email: 'new@example.test',
      specialty: 'Dermatology',
      serviceIds: [8],
    });
  });

  it('hides doctor email from USER accounts', async () => {
    const user = {
      id: 4,
      name: 'Patient',
      email: 'patient@example.test',
      role: UserRole.USER,
    };
    const result = await service.findAll(new DoctorsQueryDto(), user);
    expect(result.data[0]).not.toHaveProperty('email');
  });

  it('maps appointment and missing-service conflicts', async () => {
    repository.appointmentsExist = true;
    await expect(service.delete(1)).rejects.toBeInstanceOf(ConflictException);
    repository.appointmentsExist = false;
    await expect(
      service.update(1, { serviceIds: [1000] }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('maps missing doctors', async () => {
    await expect(
      service.findById(99, {
        id: 4,
        name: 'Patient',
        email: 'patient@example.test',
        role: UserRole.USER,
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
