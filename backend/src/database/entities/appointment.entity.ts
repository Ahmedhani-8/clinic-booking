import {
  Check,
  Column,
  Entity,
  Exclusion,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  OneToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { Relation } from 'typeorm';
import { Doctor } from './doctor.entity.js';
import { AppointmentService } from './appointment-service.entity.js';
import { Invoice } from './invoice.entity.js';
import { User } from './user.entity.js';

export enum AppointmentStatus {
  PENDING = 'PENDING',
  CONFIRMED = 'CONFIRMED',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

@Entity('appointments')
@Check('CHK_appointments_end_after_start', '"endAt" > "startAt"')
@Exclusion(
  'EX_appointments_doctor_time',
  `USING gist ("doctorId" WITH =, tstzrange("startAt", "endAt") WITH &&) WHERE ("status" <> 'CANCELLED'::"public"."appointments_status_enum")`,
)
export class Appointment {
  @PrimaryGeneratedColumn({ type: 'integer' })
  id: number;

  @Index('IDX_appointments_patientId')
  @Column({ type: 'integer' })
  patientId: number;

  @Index('IDX_appointments_doctorId')
  @Column({ type: 'integer' })
  doctorId: number;

  @Column({ type: 'timestamptz' })
  startAt: Date;

  @Column({ type: 'timestamptz' })
  endAt: Date;

  @Column({
    type: 'enum',
    enum: AppointmentStatus,
    enumName: 'appointments_status_enum',
    default: AppointmentStatus.PENDING,
  })
  status: AppointmentStatus;

  @ManyToOne(() => User, (user) => user.appointments, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'patientId' })
  patient: Relation<User>;

  @ManyToOne(() => Doctor, (doctor) => doctor.appointments, {
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'doctorId' })
  doctor: Relation<Doctor>;

  @OneToMany(
    () => AppointmentService,
    (appointmentService) => appointmentService.appointment,
  )
  services: Relation<AppointmentService[]>;

  @OneToOne(() => Invoice, (invoice) => invoice.appointment)
  invoice: Relation<Invoice | null>;
}
