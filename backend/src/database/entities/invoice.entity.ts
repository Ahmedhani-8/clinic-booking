import {
  Check,
  Column,
  Entity,
  JoinColumn,
  OneToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { Relation } from 'typeorm';
import { Appointment } from './appointment.entity.js';

@Entity('invoices')
@Check('CHK_invoices_subtotal_nonnegative', '"subtotal" >= 0')
@Check('CHK_invoices_discount_nonnegative', '"discount" >= 0')
@Check('CHK_invoices_fees_nonnegative', '"fees" >= 0')
@Check('CHK_invoices_total_nonnegative', '"total" >= 0')
export class Invoice {
  @PrimaryGeneratedColumn({ type: 'integer' })
  id: number;

  @Column({ type: 'integer' })
  appointmentId: number;

  @Column({ type: 'numeric', precision: 10, scale: 2 })
  subtotal: string;

  @Column({ type: 'numeric', precision: 10, scale: 2 })
  discount: string;

  @Column({ type: 'numeric', precision: 10, scale: 2 })
  fees: string;

  @Column({ type: 'numeric', precision: 10, scale: 2 })
  total: string;

  @OneToOne(() => Appointment, (appointment) => appointment.invoice, {
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'appointmentId' })
  appointment: Relation<Appointment>;
}
