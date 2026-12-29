import { Type } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsIn,
  IsOptional,
  IsInt,
  Min,
} from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto.js';
import { AppointmentStatus } from '../../database/entities/appointment.entity.js';

const APPOINTMENT_SORT_FIELDS = ['id', 'startAt', 'endAt', 'status'] as const;
export type AppointmentSortField = (typeof APPOINTMENT_SORT_FIELDS)[number];

export class AppointmentQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsIn(APPOINTMENT_SORT_FIELDS)
  sortBy: AppointmentSortField = 'startAt';

  @IsOptional()
  @IsEnum(AppointmentStatus)
  status?: AppointmentStatus;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  doctorId?: number;

  @IsOptional()
  @IsDateString()
  dateFrom?: string;

  @IsOptional()
  @IsDateString()
  dateTo?: string;
}
