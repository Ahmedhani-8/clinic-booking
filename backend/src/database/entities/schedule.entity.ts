import {
  Check,
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { Relation } from 'typeorm';
import { Doctor } from './doctor.entity.js';

@Entity('schedules')
@Check('CHK_schedules_dayOfWeek_range', '"dayOfWeek" BETWEEN 0 AND 6')
@Check('CHK_schedules_end_after_start', '"endTime" > "startTime"')
export class Schedule {
  @PrimaryGeneratedColumn({ type: 'integer' })
  id: number;

  @Index('IDX_schedules_doctorId')
  @Column({ type: 'integer' })
  doctorId: number;

  @Column({ type: 'integer' })
  dayOfWeek: number;

  @Column({ type: 'time' })
  startTime: string;

  @Column({ type: 'time' })
  endTime: string;

  @ManyToOne(() => Doctor, (doctor) => doctor.schedules, {
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'doctorId' })
  doctor: Relation<Doctor>;
}
