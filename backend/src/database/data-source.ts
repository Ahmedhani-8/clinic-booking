import 'reflect-metadata';
import 'dotenv/config';
import { DataSource } from 'typeorm';
import { Appointment } from './entities/appointment.entity.js';
import { AppointmentService } from './entities/appointment-service.entity.js';
import { Doctor } from './entities/doctor.entity.js';
import { DoctorService } from './entities/doctor-service.entity.js';
import { Invoice } from './entities/invoice.entity.js';
import { Leave } from './entities/leave.entity.js';
import { Schedule } from './entities/schedule.entity.js';
import { Service } from './entities/service.entity.js';
import { User } from './entities/user.entity.js';

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is required to run TypeORM migrations');
}

export default new DataSource({
  type: 'postgres',
  url: process.env.DATABASE_URL,
  entities: [
    User,
    Doctor,
    Service,
    DoctorService,
    Schedule,
    Leave,
    Appointment,
    AppointmentService,
    Invoice,
  ],
  migrations: ['src/database/migrations/*.{ts,js}'],
  synchronize: false,
});
