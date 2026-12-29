import { Inject, Injectable } from '@nestjs/common';
import { DateTime } from 'luxon';

export const SLOT_CLOCK = Symbol('SLOT_CLOCK');

export interface SlotSchedulePeriod {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
}

export interface SlotLeave {
  startDate: string;
  endDate: string;
}

export interface SlotAppointment {
  startAt: Date;
  endAt: Date;
  status: string;
}

export interface AvailableSlot {
  startAt: string;
  endAt: string;
}

export interface CalculateSlotsInput {
  date: string;
  timezone: string;
  durationMinutes: number;
  periods: SlotSchedulePeriod[];
  leaves: SlotLeave[];
  appointments: SlotAppointment[];
}

@Injectable()
export class SlotCalculator {
  constructor(@Inject(SLOT_CLOCK) private readonly now: () => Date) {}

  calculate(input: CalculateSlotsInput): AvailableSlot[] {
    const day = DateTime.fromISO(input.date, { zone: input.timezone }).startOf(
      'day',
    );
    if (!day.isValid) {
      return [];
    }
    const dayOfWeek = day.weekday % 7;
    const leaveCoversDay = input.leaves.some(
      (leave) => input.date >= leave.startDate && input.date <= leave.endDate,
    );
    if (leaveCoversDay) {
      return [];
    }

    const now = DateTime.fromJSDate(this.now()).setZone(input.timezone);
    const slots: AvailableSlot[] = [];

    for (const period of input.periods.filter(
      (item) => item.dayOfWeek === dayOfWeek,
    )) {
      let cursor = DateTime.fromISO(`${input.date}T${period.startTime}`, {
        zone: input.timezone,
        setZone: true,
      });
      const periodEnd = DateTime.fromISO(`${input.date}T${period.endTime}`, {
        zone: input.timezone,
        setZone: true,
      });
      if (!cursor.isValid || !periodEnd.isValid) {
        continue;
      }

      while (
        cursor.isValid &&
        periodEnd.isValid &&
        cursor.plus({ minutes: input.durationMinutes }).toMillis() <=
          periodEnd.toMillis()
      ) {
        const candidateEnd = cursor.plus({
          minutes: input.durationMinutes,
        });
        const overlapsAppointment = input.appointments.some(
          (appointment) =>
            appointment.status !== 'CANCELLED' &&
            cursor.toMillis() < appointment.endAt.getTime() &&
            candidateEnd.toMillis() > appointment.startAt.getTime(),
        );

        if (cursor.toMillis() > now.toMillis() && !overlapsAppointment) {
          slots.push({
            startAt: cursor.toUTC().toISO()!,
            endAt: candidateEnd.toUTC().toISO()!,
          });
        }
        cursor = cursor.plus({ minutes: 15 });
      }
    }

    return slots;
  }
}
