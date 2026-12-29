import { SlotCalculator } from './slot-calculator.js';

const utc = (value: string) => new Date(value);

describe('SlotCalculator', () => {
  const now = () => utc('2026-01-12T08:00:00.000Z');

  it('creates normal 15-minute slots inside a period', () => {
    const calculator = new SlotCalculator(now);
    const slots = calculator.calculate({
      date: '2026-01-12',
      timezone: 'UTC',
      durationMinutes: 30,
      periods: [{ dayOfWeek: 1, startTime: '09:00', endTime: '10:00' }],
      leaves: [],
      appointments: [],
    });

    expect(slots).toEqual([
      {
        startAt: '2026-01-12T09:00:00.000Z',
        endAt: '2026-01-12T09:30:00.000Z',
      },
      {
        startAt: '2026-01-12T09:15:00.000Z',
        endAt: '2026-01-12T09:45:00.000Z',
      },
      {
        startAt: '2026-01-12T09:30:00.000Z',
        endAt: '2026-01-12T10:00:00.000Z',
      },
    ]);
  });

  it('supports two periods on the same day', () => {
    const calculator = new SlotCalculator(now);
    const slots = calculator.calculate({
      date: '2026-01-12',
      timezone: 'UTC',
      durationMinutes: 30,
      periods: [
        { dayOfWeek: 1, startTime: '09:00', endTime: '09:30' },
        { dayOfWeek: 1, startTime: '11:00', endTime: '11:30' },
      ],
      leaves: [],
      appointments: [],
    });
    expect(slots).toHaveLength(2);
  });

  it('returns no slot when the duration does not fit', () => {
    const calculator = new SlotCalculator(now);
    expect(
      calculator.calculate({
        date: '2026-01-12',
        timezone: 'UTC',
        durationMinutes: 30,
        periods: [{ dayOfWeek: 1, startTime: '09:00', endTime: '09:15' }],
        leaves: [],
        appointments: [],
      }),
    ).toEqual([]);
  });

  it('excludes a leave day', () => {
    const calculator = new SlotCalculator(now);
    expect(
      calculator.calculate({
        date: '2026-01-12',
        timezone: 'UTC',
        durationMinutes: 30,
        periods: [{ dayOfWeek: 1, startTime: '09:00', endTime: '10:00' }],
        leaves: [{ startDate: '2026-01-12', endDate: '2026-01-12' }],
        appointments: [],
      }),
    ).toEqual([]);
  });

  it('excludes times overlapping a non-cancelled appointment', () => {
    const calculator = new SlotCalculator(now);
    const slots = calculator.calculate({
      date: '2026-01-12',
      timezone: 'UTC',
      durationMinutes: 30,
      periods: [{ dayOfWeek: 1, startTime: '09:00', endTime: '10:00' }],
      leaves: [],
      appointments: [
        {
          startAt: utc('2026-01-12T09:30:00.000Z'),
          endAt: utc('2026-01-12T10:00:00.000Z'),
          status: 'CONFIRMED',
        },
      ],
    });
    expect(slots.map((slot) => slot.startAt)).not.toContain(
      '2026-01-12T09:15:00.000Z',
    );
  });

  it('allows back-to-back appointments and exact boundaries', () => {
    const calculator = new SlotCalculator(now);
    const slots = calculator.calculate({
      date: '2026-01-12',
      timezone: 'UTC',
      durationMinutes: 30,
      periods: [{ dayOfWeek: 1, startTime: '09:00', endTime: '10:30' }],
      leaves: [],
      appointments: [
        {
          startAt: utc('2026-01-12T09:30:00.000Z'),
          endAt: utc('2026-01-12T10:00:00.000Z'),
          status: 'CONFIRMED',
        },
        {
          startAt: utc('2026-01-12T10:00:00.000Z'),
          endAt: utc('2026-01-12T10:30:00.000Z'),
          status: 'PENDING',
        },
      ],
    });
    expect(slots.map((slot) => slot.startAt)).toContain(
      '2026-01-12T09:00:00.000Z',
    );
  });

  it('ignores cancelled appointments', () => {
    const calculator = new SlotCalculator(now);
    const slots = calculator.calculate({
      date: '2026-01-12',
      timezone: 'UTC',
      durationMinutes: 30,
      periods: [{ dayOfWeek: 1, startTime: '09:00', endTime: '10:00' }],
      leaves: [],
      appointments: [
        {
          startAt: utc('2026-01-12T09:00:00.000Z'),
          endAt: utc('2026-01-12T10:00:00.000Z'),
          status: 'CANCELLED',
        },
      ],
    });
    expect(slots).toHaveLength(3);
  });

  it('filters past times on today', () => {
    const calculator = new SlotCalculator(() =>
      utc('2026-01-12T09:30:00.000Z'),
    );
    const slots = calculator.calculate({
      date: '2026-01-12',
      timezone: 'UTC',
      durationMinutes: 30,
      periods: [{ dayOfWeek: 1, startTime: '09:00', endTime: '11:00' }],
      leaves: [],
      appointments: [],
    });
    expect(slots[0].startAt).toBe('2026-01-12T09:45:00.000Z');
  });

  it('handles a daylight saving change day', () => {
    const calculator = new SlotCalculator(now);
    const slots = calculator.calculate({
      date: '2026-03-08',
      timezone: 'America/New_York',
      durationMinutes: 30,
      periods: [{ dayOfWeek: 0, startTime: '09:00', endTime: '10:00' }],
      leaves: [],
      appointments: [],
    });
    expect(slots[0]).toEqual({
      startAt: '2026-03-08T13:00:00.000Z',
      endAt: '2026-03-08T13:30:00.000Z',
    });
  });
});
