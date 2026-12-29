import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { ActivityLogsModule } from '../activity-logs/activity-logs.module.js';
import { DoctorsModule } from '../doctors/doctors.module.js';
import { AppointmentsController } from './appointments.controller.js';
import { APPOINTMENTS_REPOSITORY } from './appointments.tokens.js';
import { AppointmentsService } from './appointments.service.js';
import { TypeOrmAppointmentsRepository } from './typeorm-appointments.repository.js';
import { SlotCalculator, SLOT_CLOCK } from '../doctors/slot-calculator.js';

@Module({
  imports: [AuthModule, DatabaseModule, DoctorsModule, ActivityLogsModule],
  controllers: [AppointmentsController],
  providers: [
    AppointmentsService,
    {
      provide: APPOINTMENTS_REPOSITORY,
      useClass: TypeOrmAppointmentsRepository,
    },
    SlotCalculator,
    { provide: SLOT_CLOCK, useFactory: () => () => new Date() },
  ],
})
export class AppointmentsModule {}
