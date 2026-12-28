import type { Service } from '../database/entities/service.entity.js';
import type { PaginatedResult } from '../common/pagination.js';
import type { ServicesQueryDto } from './dto/services-query.dto.js';

export type CreateServiceInput = Pick<
  Service,
  'name' | 'price' | 'durationMinutes'
>;
export type UpdateServiceInput = {
  name?: string;
  price?: string;
  durationMinutes?: number;
};

export interface ServicesRepository {
  findAll(query: ServicesQueryDto): Promise<PaginatedResult<Service>>;
  findById(id: number): Promise<Service | null>;
  create(input: CreateServiceInput): Promise<Service>;
  update(id: number, input: UpdateServiceInput): Promise<Service | null>;
  delete(id: number): Promise<boolean>;
}
