import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { PaginatedResult } from '../common/pagination.js';
import type { Service } from '../database/entities/service.entity.js';
import type { CreateServiceDto } from './dto/create-service.dto.js';
import type { ServicesQueryDto } from './dto/services-query.dto.js';
import type { UpdateServiceDto } from './dto/update-service.dto.js';
import type {
  ServicesRepository,
  UpdateServiceInput,
} from './services.interfaces.js';
import { SERVICES_REPOSITORY } from './services.tokens.js';

export interface ServiceResponse {
  id: number;
  name: string;
  price: number;
  durationMinutes: number;
}

const toServiceResponse = (service: Service): ServiceResponse => ({
  id: service.id,
  name: service.name,
  price: Number(service.price),
  durationMinutes: service.durationMinutes,
});

@Injectable()
export class ServicesService {
  constructor(
    @Inject(SERVICES_REPOSITORY)
    private readonly servicesRepository: ServicesRepository,
  ) {}

  async findAll(
    query: ServicesQueryDto,
  ): Promise<PaginatedResult<ServiceResponse>> {
    if (
      query.minPrice !== undefined &&
      query.maxPrice !== undefined &&
      query.minPrice > query.maxPrice
    ) {
      throw new BadRequestException('minPrice must not exceed maxPrice');
    }
    const result = await this.servicesRepository.findAll(query);
    return { ...result, data: result.data.map(toServiceResponse) };
  }

  async findById(id: number): Promise<ServiceResponse> {
    const service = await this.servicesRepository.findById(id);
    if (!service) {
      throw new NotFoundException('Service not found');
    }
    return toServiceResponse(service);
  }

  async create(input: CreateServiceDto): Promise<ServiceResponse> {
    return toServiceResponse(
      await this.servicesRepository.create({
        name: input.name.trim(),
        price: input.price.toFixed(2),
        durationMinutes: input.durationMinutes,
      }),
    );
  }

  async update(id: number, input: UpdateServiceDto): Promise<ServiceResponse> {
    const update: UpdateServiceInput = {};
    if (input.name !== undefined) {
      update.name = input.name.trim();
    }
    if (input.price !== undefined) {
      update.price = input.price.toFixed(2);
    }
    if (input.durationMinutes !== undefined) {
      update.durationMinutes = input.durationMinutes;
    }
    const service = await this.servicesRepository.update(id, update);
    if (!service) {
      throw new NotFoundException('Service not found');
    }
    return toServiceResponse(service);
  }

  async delete(id: number): Promise<void> {
    if (!(await this.servicesRepository.delete(id))) {
      throw new NotFoundException('Service not found');
    }
  }
}
