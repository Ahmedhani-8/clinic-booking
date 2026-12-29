import { Type } from 'class-transformer';
import { ArrayUnique, IsArray, ValidateNested } from 'class-validator';
import { SchedulePeriodDto } from './schedule-period.dto.js';

export class ReplaceScheduleDto {
  @IsArray()
  @ArrayUnique(
    (period) => `${period.dayOfWeek}:${period.startTime}:${period.endTime}`,
  )
  @ValidateNested({ each: true })
  @Type(() => SchedulePeriodDto)
  periods: SchedulePeriodDto[];
}
