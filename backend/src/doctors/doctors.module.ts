import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { DoctorsController } from './doctors.controller.js';
import { DOCTORS_REPOSITORY } from './doctors.tokens.js';
import { DoctorsService } from './doctors.service.js';
import { TypeOrmDoctorsRepository } from './typeorm-doctors.repository.js';

@Module({
  imports: [AuthModule, DatabaseModule],
  controllers: [DoctorsController],
  providers: [
    DoctorsService,
    { provide: DOCTORS_REPOSITORY, useClass: TypeOrmDoctorsRepository },
  ],
})
export class DoctorsModule {}
