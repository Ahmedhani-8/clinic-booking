import { IsISO8601, Matches } from 'class-validator';

export class RescheduleAppointmentDto {
  @IsISO8601({ strict: true, strictSeparator: true })
  @Matches(/(?:Z|[+-]\d{2}:\d{2})$/i, {
    message: 'startAt must include a timezone offset',
  })
  startAt: string;
}
