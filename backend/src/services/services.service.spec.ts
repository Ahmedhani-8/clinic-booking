import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Service } from '../database/entities/service.entity.js';
import { ServicesQueryDto } from './dto/services-query.dto.js';
import type { ServicesRepository } from './services.interfaces.js';
import { SERVICES_REPOSITORY } from './services.tokens.js';
import { ServicesService } from './services.service.js';

class FakeServicesRepository implements ServicesRepository {
  readonly services: Service[] = [
    Object.assign(new Service(), {
      id: 1,
      name: 'Consultation',
      price: '25.50',
      durationMinutes: 30,
    }),
  ];

  async findAll(query: ServicesQueryDto) {
    return {
      data: this.services,
      meta: {
        page: query.page,
        limit: query.limit,
        total: this.services.length,
        totalPages: 1,
      },
    };
  }

  async findById(id: number) {
    return this.services.find((service) => service.id === id) ?? null;
  }

  async create(input: Parameters<ServicesRepository['create']>[0]) {
    const service = Object.assign(new Service(), { id: 2, ...input });
    this.services.push(service);
    return service;
  }

  async update(id: number, input: Parameters<ServicesRepository['update']>[1]) {
    const service = await this.findById(id);
    if (!service) {
      return null;
    }
    Object.assign(service, input);
    return service;
  }

  async delete(id: number) {
    const index = this.services.findIndex((service) => service.id === id);
    if (index < 0) {
      return false;
    }
    this.services.splice(index, 1);
    return true;
  }
}

describe('ServicesService', () => {
  let service: ServicesService;
  let repository: FakeServicesRepository;

  beforeEach(async () => {
    repository = new FakeServicesRepository();
    const module = await Test.createTestingModule({
      providers: [
        ServicesService,
        { provide: SERVICES_REPOSITORY, useValue: repository },
      ],
    }).compile();
    service = module.get(ServicesService);
  });

  it('returns paginated services with numeric prices', async () => {
    const result = await service.findAll(new ServicesQueryDto());

    expect(result.data[0].price).toBe(25.5);
    expect(result.meta).toEqual({
      page: 1,
      limit: 10,
      total: 1,
      totalPages: 1,
    });
  });

  it('formats prices and reports missing records', async () => {
    await service.create({
      name: 'Follow-up',
      price: 18.5,
      durationMinutes: 20,
    });
    expect(repository.services[1].price).toBe('18.50');
    await expect(service.findById(99)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('rejects an inverted price range', async () => {
    const query = Object.assign(new ServicesQueryDto(), {
      minPrice: 20,
      maxPrice: 10,
    });
    await expect(service.findAll(query)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});
