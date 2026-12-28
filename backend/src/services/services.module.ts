import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { ServicesController } from './services.controller.js';
import { SERVICES_REPOSITORY } from './services.tokens.js';
import { ServicesService } from './services.service.js';
import { TypeOrmServicesRepository } from './typeorm-services.repository.js';

@Module({
  imports: [DatabaseModule],
  controllers: [ServicesController],
  providers: [
    ServicesService,
    { provide: SERVICES_REPOSITORY, useClass: TypeOrmServicesRepository },
  ],
})
export class ServicesModule {}
