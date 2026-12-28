import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { USERS_MANAGEMENT_REPOSITORY } from './users.tokens.js';
import { TypeOrmUsersManagementRepository } from './typeorm-users-management.repository.js';
import { UsersController } from './users.controller.js';
import { UsersService } from './users.service.js';

@Module({
  imports: [AuthModule, DatabaseModule],
  controllers: [UsersController],
  providers: [
    UsersService,
    {
      provide: USERS_MANAGEMENT_REPOSITORY,
      useClass: TypeOrmUsersManagementRepository,
    },
  ],
})
export class UsersModule {}
