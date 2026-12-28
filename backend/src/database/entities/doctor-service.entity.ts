import { Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import type { Relation } from 'typeorm';
import { Doctor } from './doctor.entity.js';
import { Service } from './service.entity.js';

@Entity('doctor_services')
@Index('IDX_doctor_services_serviceId', ['serviceId'])
export class DoctorService {
  @PrimaryColumn({ type: 'integer' })
  doctorId: number;

  @PrimaryColumn({ type: 'integer' })
  serviceId: number;

  @ManyToOne(() => Doctor, (doctor) => doctor.services, {
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'doctorId' })
  doctor: Relation<Doctor>;

  @ManyToOne(() => Service, (service) => service.doctors, {
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'serviceId' })
  service: Relation<Service>;
}
