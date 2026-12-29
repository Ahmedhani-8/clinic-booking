import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { DoctorsController } from './doctors.controller.js';
import { DOCTORS_REPOSITORY } from './doctors.tokens.js';
import { DoctorsService } from './doctors.service.js';
import { TypeOrmDoctorsRepository } from './typeorm-doctors.repository.js';
import { DOCTOR_SCHEDULING_REPOSITORY } from './doctors.tokens.js';
import { TypeOrmDoctorSchedulingRepository } from './typeorm-doctor-scheduling.repository.js';
import { DoctorSchedulingService } from './doctor-scheduling.service.js';
import { SLOT_CLOCK, SlotCalculator } from './slot-calculator.js';

@Module({
  imports: [AuthModule, DatabaseModule],
  controllers: [DoctorsController],
  providers: [
    DoctorsService,
    { provide: DOCTORS_REPOSITORY, useClass: TypeOrmDoctorsRepository },
    DoctorSchedulingService,
    SlotCalculator,
    {
      provide: DOCTOR_SCHEDULING_REPOSITORY,
      useClass: TypeOrmDoctorSchedulingRepository,
    },
    { provide: SLOT_CLOCK, useFactory: () => () => new Date() },
  ],
})
export class DoctorsModule {}
