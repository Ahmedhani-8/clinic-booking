import {
  Check,
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
} from 'typeorm';
import type { Relation } from 'typeorm';
import { Appointment } from './appointment.entity.js';
import { Service } from './service.entity.js';

@Entity('appointment_services')
@Check('CHK_appointment_services_price_nonnegative', '"price" >= 0')
@Index('IDX_appointment_services_serviceId', ['serviceId'])
export class AppointmentService {
  @PrimaryColumn({ type: 'integer' })
  appointmentId: number;

  @PrimaryColumn({ type: 'integer' })
  serviceId: number;

  @Column({ type: 'numeric', precision: 10, scale: 2 })
  price: string;

  @ManyToOne(() => Appointment, (appointment) => appointment.services, {
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'appointmentId' })
  appointment: Relation<Appointment>;

  @ManyToOne(() => Service, (service) => service.appointments, {
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'serviceId' })
  service: Relation<Service>;
}
