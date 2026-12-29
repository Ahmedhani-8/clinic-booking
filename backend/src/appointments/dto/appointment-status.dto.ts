import { IsEnum } from 'class-validator';
import { AppointmentStatus } from '../../database/entities/appointment.entity.js';

export class AppointmentStatusDto {
  @IsEnum(AppointmentStatus)
  status: AppointmentStatus;
}
