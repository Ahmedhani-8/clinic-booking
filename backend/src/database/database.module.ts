import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Appointment } from './entities/appointment.entity.js';
import { AppointmentService } from './entities/appointment-service.entity.js';
import { Doctor } from './entities/doctor.entity.js';
import { DoctorService } from './entities/doctor-service.entity.js';
import { Invoice } from './entities/invoice.entity.js';
import { Leave } from './entities/leave.entity.js';
import { Schedule } from './entities/schedule.entity.js';
import { Service } from './entities/service.entity.js';
import { User } from './entities/user.entity.js';
import {
  ActivityLog,
  ActivityLogSchema,
} from './schemas/activity-log.schema.js';
import {
  Notification,
  NotificationSchema,
} from './schemas/notification.schema.js';
import { Preference, PreferenceSchema } from './schemas/preference.schema.js';

const entities = [
  User,
  Doctor,
  Service,
  DoctorService,
  Schedule,
  Leave,
  Appointment,
  AppointmentService,
  Invoice,
];

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        type: 'postgres' as const,
        url: configService.getOrThrow<string>('DATABASE_URL'),
        entities,
        synchronize: false,
        migrationsRun: false,
        manualInitialization: true,
      }),
    }),
    TypeOrmModule.forFeature(entities),
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        uri: configService.getOrThrow<string>('MONGODB_URI'),
        lazyConnection: true,
      }),
    }),
    MongooseModule.forFeature([
      { name: ActivityLog.name, schema: ActivityLogSchema },
      { name: Notification.name, schema: NotificationSchema },
      { name: Preference.name, schema: PreferenceSchema },
    ]),
  ],
  exports: [TypeOrmModule, MongooseModule],
})
export class DatabaseModule {}
