import {
  Column,
  Entity,
  JoinColumn,
  OneToMany,
  OneToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { Relation } from 'typeorm';
import { Appointment } from './appointment.entity.js';
import { DoctorService } from './doctor-service.entity.js';
import { Leave } from './leave.entity.js';
import { Schedule } from './schedule.entity.js';
import { User } from './user.entity.js';

@Entity('doctors')
export class Doctor {
  @PrimaryGeneratedColumn({ type: 'integer' })
  id: number;

  @Column({ type: 'integer' })
  userId: number;

  @Column({ type: 'varchar' })
  specialty: string;

  @OneToOne(() => User, (user) => user.doctor, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'userId' })
  user: Relation<User>;

  @OneToMany(() => DoctorService, (doctorService) => doctorService.doctor)
  services: Relation<DoctorService[]>;

  @OneToMany(() => Schedule, (schedule) => schedule.doctor)
  schedules: Relation<Schedule[]>;

  @OneToMany(() => Leave, (leave) => leave.doctor)
  leaves: Relation<Leave[]>;

  @OneToMany(() => Appointment, (appointment) => appointment.doctor)
  appointments: Relation<Appointment[]>;
}
