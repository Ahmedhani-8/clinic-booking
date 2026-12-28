import { Type } from 'class-transformer';
import { IsIn, IsNumber, IsOptional, Max, Min } from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto.js';

export const SERVICE_SORT_FIELDS = [
  'id',
  'name',
  'price',
  'durationMinutes',
] as const;
export type ServiceSortField = (typeof SERVICE_SORT_FIELDS)[number];

export class ServicesQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsIn(SERVICE_SORT_FIELDS)
  sortBy: ServiceSortField = 'id';

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(99_999_999.99)
  minPrice?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(99_999_999.99)
  maxPrice?: number;
}
