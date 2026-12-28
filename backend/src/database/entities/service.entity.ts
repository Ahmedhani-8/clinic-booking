import {
  Check,
  Column,
  Entity,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { Relation } from 'typeorm';
import { AppointmentService } from './appointment-service.entity.js';
import { DoctorService } from './doctor-service.entity.js';

@Entity('services')
@Check('CHK_services_price_nonnegative', '"price" >= 0')
@Check('CHK_services_duration_positive', '"durationMinutes" > 0')
export class Service {
  @PrimaryGeneratedColumn({ type: 'integer' })
  id: number;

  @Column({ type: 'varchar' })
  name: string;

  @Column({ type: 'numeric', precision: 10, scale: 2 })
  price: string;

  @Column({ type: 'integer' })
  durationMinutes: number;

  @OneToMany(() => DoctorService, (doctorService) => doctorService.service)
  doctors: Relation<DoctorService[]>;

  @OneToMany(
    () => AppointmentService,
    (appointmentService) => appointmentService.service,
  )
  appointments: Relation<AppointmentService[]>;
}
