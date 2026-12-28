import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Min } from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto.js';

export const DOCTOR_SORT_FIELDS = ['id', 'name', 'specialty'] as const;
export type DoctorSortField = (typeof DOCTOR_SORT_FIELDS)[number];

export class DoctorsQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsIn(DOCTOR_SORT_FIELDS)
  sortBy: DoctorSortField = 'id';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  serviceId?: number;

  @IsOptional()
  @IsString()
  specialty?: string;
}
