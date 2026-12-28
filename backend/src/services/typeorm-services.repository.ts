import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { paginatedResult } from '../common/pagination.js';
import { Service } from '../database/entities/service.entity.js';
import type {
  CreateServiceInput,
  ServicesRepository,
  UpdateServiceInput,
} from './services.interfaces.js';
import type {
  ServiceSortField,
  ServicesQueryDto,
} from './dto/services-query.dto.js';

const SERVICE_SORT_COLUMNS: Record<ServiceSortField, string> = {
  id: 'service.id',
  name: 'service.name',
  price: 'service.price',
  durationMinutes: 'service.durationMinutes',
} as const;

@Injectable()
export class TypeOrmServicesRepository implements ServicesRepository {
  constructor(
    @InjectRepository(Service)
    private readonly services: Repository<Service>,
  ) {}

  async findAll(query: ServicesQueryDto) {
    const builder = this.services.createQueryBuilder('service');
    if (query.search) {
      builder.andWhere('service.name ILIKE :search', {
        search: `%${query.search}%`,
      });
    }
    if (query.minPrice !== undefined) {
      builder.andWhere('service.price >= :minPrice', {
        minPrice: query.minPrice,
      });
    }
    if (query.maxPrice !== undefined) {
      builder.andWhere('service.price <= :maxPrice', {
        maxPrice: query.maxPrice,
      });
    }

    const sortColumn = SERVICE_SORT_COLUMNS[query.sortBy];
    const [data, total] = await builder
      .orderBy(sortColumn, query.sortOrder)
      .skip((query.page - 1) * query.limit)
      .take(query.limit)
      .getManyAndCount();

    return paginatedResult(query, data, total);
  }

  findById(id: number): Promise<Service | null> {
    return this.services.findOne({ where: { id } });
  }

  create(input: CreateServiceInput): Promise<Service> {
    return this.services.save(this.services.create(input));
  }

  async update(id: number, input: UpdateServiceInput): Promise<Service | null> {
    const service = await this.services.findOne({ where: { id } });
    if (!service) {
      return null;
    }
    return this.services.save(this.services.merge(service, input));
  }

  async delete(id: number): Promise<boolean> {
    const result = await this.services.delete(id);
    return (result.affected ?? 0) > 0;
  }
}
