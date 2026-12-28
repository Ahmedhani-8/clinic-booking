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

@Entity('doctor_leaves')
@Check('CHK_doctor_leaves_end_on_or_after_start', '"endDate" >= "startDate"')
export class Leave {
  @PrimaryGeneratedColumn({ type: 'integer' })
  id: number;

  @Index('IDX_doctor_leaves_doctorId')
  @Column({ type: 'integer' })
  doctorId: number;

  @Column({ type: 'date' })
  startDate: string;

  @Column({ type: 'date' })
  endDate: string;

  @ManyToOne(() => Doctor, (doctor) => doctor.leaves, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'doctorId' })
  doctor: Relation<Doctor>;
}
