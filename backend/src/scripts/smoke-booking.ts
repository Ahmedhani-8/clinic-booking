import { randomBytes, randomUUID } from 'node:crypto';
import { createConnection } from 'mongoose';
import { Pool } from 'pg';
import type { PoolClient } from 'pg';
import { DateTime } from 'luxon';

interface JsonObject {
  [key: string]: unknown;
  accessToken?: string;
  user?: { role?: string };
  id?: number;
  userId?: number;
  durationMinutes?: number;
  subtotal?: number;
  discount?: number;
  fees?: number;
  total?: number;
  slots?: Array<{ startAt: string; endAt: string }>;
  invoice?: {
    subtotal?: number;
    discount?: number;
    fees?: number;
    total?: number;
  };
  status?: string;
  startAt?: string;
}

const requestedApiUrl =
  process.env.API_URL ?? `http://localhost:${process.env.PORT ?? '3000'}/api`;
let apiBase = '';
let pool: Pool | undefined;
let mongoConnection: ReturnType<typeof createConnection> | undefined;
let adminToken: string | undefined;
let patientToken: string | undefined;
let staffToken: string | undefined;
let serviceId: number | undefined;
let doctorId: number | undefined;
let doctorUserId: number | undefined;
let patientId: number | undefined;
const appointmentIds = new Set<number>();
let failures = 0;
let activeCheck = 'validate localhost API and environment';
let activeCheckPassed = false;

const beginCheck = (name: string): void => {
  activeCheck = name;
  activeCheckPassed = false;
};

const passCheck = (): void => {
  console.log(`PASS ${activeCheck}`);
  activeCheckPassed = true;
};

const api = async (
  path: string,
  method: string,
  token?: string,
  body?: unknown,
): Promise<{ status: number; body: JsonObject | null }> => {
  const response = await fetch(`${apiBase}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return {
    status: response.status,
    body: (await response.json().catch(() => null)) as JsonObject | null,
  };
};

const requireStatus = (
  response: { status: number; body: JsonObject | null },
  status: number,
): JsonObject => {
  if (response.status !== status || !response.body) {
    throw new Error('Unexpected API result');
  }
  return response.body;
};

const deleteCreatedRows = async (): Promise<void> => {
  if (
    pool &&
    (appointmentIds.size > 0 ||
      doctorId !== undefined ||
      serviceId !== undefined ||
      patientId !== undefined)
  ) {
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      const ids = new Set(appointmentIds);
      if (patientId !== undefined && doctorId !== undefined) {
        const found = await client.query<{ id: number }>(
          'SELECT "id" FROM "appointments" WHERE "patientId" = $1 AND "doctorId" = $2',
          [patientId, doctorId],
        );
        for (const row of found.rows) {
          ids.add(row.id);
          appointmentIds.add(row.id);
        }
      }
      const appointmentIdList = [...ids];
      await client.query(
        'DELETE FROM "invoices" WHERE "appointmentId" = ANY($1::integer[])',
        [appointmentIdList],
      );
      await client.query(
        'DELETE FROM "appointment_services" WHERE "appointmentId" = ANY($1::integer[])',
        [appointmentIdList],
      );
      await client.query(
        'DELETE FROM "appointments" WHERE "id" = ANY($1::integer[])',
        [appointmentIdList],
      );
      if (doctorId !== undefined) {
        await client.query('DELETE FROM "schedules" WHERE "doctorId" = $1', [
          doctorId,
        ]);
        await client.query(
          'DELETE FROM "doctor_leaves" WHERE "doctorId" = $1',
          [doctorId],
        );
        await client.query(
          'DELETE FROM "doctor_services" WHERE "doctorId" = $1',
          [doctorId],
        );
        let relatedUserId = doctorUserId;
        if (relatedUserId === undefined) {
          const result = await client.query<{ userId: number }>(
            'SELECT "userId" FROM "doctors" WHERE "id" = $1',
            [doctorId],
          );
          relatedUserId = result.rows[0]?.userId;
        }
        await client.query('DELETE FROM "doctors" WHERE "id" = $1', [doctorId]);
        if (relatedUserId !== undefined) {
          await client.query('DELETE FROM "users" WHERE "id" = $1', [
            relatedUserId,
          ]);
        }
      }
      if (serviceId !== undefined) {
        await client.query('DELETE FROM "services" WHERE "id" = $1', [
          serviceId,
        ]);
      }
      if (patientId !== undefined) {
        await client.query('DELETE FROM "users" WHERE "id" = $1', [patientId]);
      }
      await client.query('COMMIT');
      console.log('PASS cleanup PostgreSQL test rows');
    } catch {
      await client?.query('ROLLBACK').catch(() => undefined);
      failures += 1;
      console.log('FAIL cleanup PostgreSQL test rows');
    } finally {
      client?.release();
    }
  }

  if (
    appointmentIds.size > 0 &&
    process.env.MONGODB_URI &&
    mongoConnection?.db
  ) {
    try {
      await mongoConnection.db.collection('activitylogs').deleteMany({
        entity: 'appointment',
        entityId: { $in: [...appointmentIds].map(String) },
      });
      console.log('PASS cleanup MongoDB activity rows');
    } catch {
      failures += 1;
      console.log('FAIL cleanup MongoDB activity rows');
    }
  }
};

const run = async (): Promise<void> => {
  beginCheck('validate localhost API and environment');
  const url = new URL(requestedApiUrl);
  if (
    url.protocol !== 'http:' ||
    !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
    url.username.length > 0 ||
    url.password.length > 0
  ) {
    throw new Error('API_URL must be an unauthenticated localhost URL');
  }
  apiBase = url.toString().replace(/\/+$/, '');
  if (!url.pathname.endsWith('/api')) {
    apiBase += '/api';
  }

  if (!process.env.ADMIN_EMAIL || !process.env.ADMIN_PASSWORD) {
    throw new Error('ADMIN_EMAIL and ADMIN_PASSWORD are required');
  }
  if (!process.env.DATABASE_URL || !process.env.MONGODB_URI) {
    throw new Error('DATABASE_URL and MONGODB_URI are required');
  }

  passCheck();
  beginCheck('connect smoke-test databases');
  pool = new Pool({ connectionString: process.env.DATABASE_URL });
  mongoConnection = createConnection(process.env.MONGODB_URI);
  await Promise.all([pool.query('SELECT 1'), mongoConnection.asPromise()]);

  passCheck();
  beginCheck('admin login');
  const adminLogin = requireStatus(
    await api('/auth/login', 'POST', undefined, {
      email: process.env.ADMIN_EMAIL,
      password: process.env.ADMIN_PASSWORD,
    }),
    200,
  );
  adminToken = adminLogin.accessToken;
  if (!adminToken || adminLogin.user?.role !== 'ADMIN') {
    throw new Error('Admin login failed');
  }
  passCheck();

  const unique = randomUUID();
  const patientEmail = `smoke.patient.${unique}@clinic.test`;
  const doctorEmail = `smoke.doctor.${unique}@clinic.test`;
  const generatedPassword = randomBytes(24).toString('hex');
  beginCheck('create unique service');
  const service = requireStatus(
    await api('/services', 'POST', adminToken, {
      name: `Smoke service ${unique}`,
      price: 50,
      durationMinutes: 30,
    }),
    201,
  );
  serviceId = service.id;
  if (!serviceId) throw new Error('Service creation failed');
  passCheck();

  beginCheck('create unique patient');
  const patient = requireStatus(
    await api('/users', 'POST', adminToken, {
      name: `Smoke patient ${unique}`,
      email: patientEmail,
      password: generatedPassword,
      role: 'USER',
    }),
    201,
  );
  patientId = patient.id;
  if (!patientId) throw new Error('Patient creation failed');
  passCheck();

  beginCheck('create unique doctor');
  const doctor = requireStatus(
    await api('/doctors', 'POST', adminToken, {
      name: `Smoke doctor ${unique}`,
      email: doctorEmail,
      password: generatedPassword,
      specialty: 'Smoke test',
      serviceIds: [serviceId],
    }),
    201,
  );
  doctorId = doctor.id;
  doctorUserId = doctor.userId;
  if (!doctorId || !doctorUserId) throw new Error('Doctor creation failed');
  passCheck();

  beginCheck('test account logins');
  const staffLogin = requireStatus(
    await api('/auth/login', 'POST', undefined, {
      email: doctorEmail,
      password: generatedPassword,
    }),
    200,
  );
  staffToken = staffLogin.accessToken;
  const patientLogin = requireStatus(
    await api('/auth/login', 'POST', undefined, {
      email: patientEmail,
      password: generatedPassword,
    }),
    200,
  );
  patientToken = patientLogin.accessToken;
  if (!staffToken || !patientToken)
    throw new Error('Test account login failed');
  passCheck();

  beginCheck('set weekly schedule');
  const periods = Array.from({ length: 7 }, (_, dayOfWeek) => ({
    dayOfWeek,
    startTime: '09:00',
    endTime: '17:00',
  }));
  requireStatus(
    await api(`/doctors/${doctorId}/schedule`, 'PUT', staffToken, { periods }),
    200,
  );
  passCheck();

  beginCheck('quote invoice amounts');
  const quote = requireStatus(
    await api('/appointments/quote', 'POST', patientToken, {
      doctorId,
      serviceIds: [serviceId],
    }),
    200,
  );
  if (
    quote.durationMinutes !== 30 ||
    quote.subtotal !== 50 ||
    quote.discount !== 0 ||
    quote.fees !== 5 ||
    quote.total !== 55
  ) {
    throw new Error('Quote amounts mismatch');
  }
  passCheck();

  beginCheck('locate available booking slot');
  const clinicTimezone = process.env.CLINIC_TIMEZONE ?? 'Asia/Hebron';
  let selectedDate: DateTime | undefined;
  let selectedStartAt: string | undefined;
  for (let offset = 3; offset <= 60 && !selectedStartAt; offset += 1) {
    const date = DateTime.now()
      .setZone(clinicTimezone)
      .startOf('day')
      .plus({ days: offset });
    const slots = requireStatus(
      await api(
        `/doctors/${doctorId}/slots?date=${date.toISODate()}&serviceIds=${serviceId}`,
        'GET',
        patientToken,
      ),
      200,
    );
    const availableSlots = slots.slots ?? [];
    if (availableSlots.length > 1) {
      selectedDate = date;
      selectedStartAt = availableSlots[0].startAt;
    }
  }
  if (!selectedDate || !selectedStartAt) {
    throw new Error('No future smoke-test slot was found');
  }
  passCheck();

  beginCheck('concurrent booking creates exactly one appointment');
  const simultaneous = await Promise.all([
    api('/appointments', 'POST', patientToken, {
      doctorId,
      serviceIds: [serviceId],
      startAt: selectedStartAt,
    }),
    api('/appointments', 'POST', patientToken, {
      doctorId,
      serviceIds: [serviceId],
      startAt: selectedStartAt,
    }),
  ]);
  const createdAppointments = simultaneous
    .filter((response) => response.status === 201)
    .map((response) => response.body)
    .filter((body): body is JsonObject => body !== null);
  const conflicts = simultaneous.filter((response) => response.status === 409);
  for (const appointment of createdAppointments) {
    if (typeof appointment.id === 'number') appointmentIds.add(appointment.id);
  }
  if (createdAppointments.length !== 1 || conflicts.length !== 1) {
    throw new Error(
      'Concurrent booking did not produce one success and one conflict',
    );
  }
  passCheck();

  beginCheck('verify appointment invoice snapshot');
  const appointment = createdAppointments[0];
  if (
    appointment.invoice?.subtotal !== 50 ||
    appointment.invoice?.discount !== 0 ||
    appointment.invoice?.fees !== 5 ||
    appointment.invoice?.total !== 55
  ) {
    throw new Error('Persisted invoice amounts mismatch');
  }
  passCheck();

  beginCheck('retrieve invoice');
  const invoice = requireStatus(
    await api(`/appointments/${appointment.id}/invoice`, 'GET', patientToken),
    200,
  );
  if (invoice.total !== 55) throw new Error('Invoice endpoint mismatch');
  passCheck();

  beginCheck('reschedule appointment');
  const rescheduleDate = selectedDate.plus({ days: 1 });
  const replacementSlots = requireStatus(
    await api(
      `/doctors/${doctorId}/slots?date=${rescheduleDate.toISODate()}&serviceIds=${serviceId}`,
      'GET',
      patientToken,
    ),
    200,
  );
  const replacementStart = replacementSlots.slots?.[0]?.startAt;
  if (!replacementStart || replacementStart === selectedStartAt) {
    throw new Error('Replacement slot was not available');
  }
  const moved = requireStatus(
    await api(
      `/appointments/${appointment.id}/reschedule`,
      'PATCH',
      patientToken,
      { startAt: replacementStart },
    ),
    200,
  );
  if (moved.status !== 'PENDING' || moved.startAt !== replacementStart) {
    throw new Error('Appointment reschedule failed');
  }
  passCheck();

  beginCheck('assigned staff confirms appointment');
  const confirmed = requireStatus(
    await api(`/appointments/${appointment.id}/status`, 'PATCH', staffToken, {
      status: 'CONFIRMED',
    }),
    200,
  );
  if (confirmed.status !== 'CONFIRMED') {
    throw new Error('Appointment confirmation failed');
  }
  passCheck();

  beginCheck('assigned staff cancels appointment');
  const cancelled = requireStatus(
    await api(`/appointments/${appointment.id}/cancel`, 'PATCH', staffToken),
    200,
  );
  if (cancelled.status !== 'CANCELLED') {
    throw new Error('Appointment cancellation failed');
  }
  passCheck();
};

try {
  await run();
} catch {
  if (!activeCheckPassed) {
    failures += 1;
    console.log(`FAIL ${activeCheck}`);
  }
} finally {
  await deleteCreatedRows();
  await Promise.all([
    pool?.end().catch(() => undefined),
    mongoConnection?.close().catch(() => undefined),
  ]);
}

console.log(failures === 0 ? 'PASS smoke:booking' : 'FAIL smoke:booking');
if (failures > 0) {
  process.exitCode = 1;
}
