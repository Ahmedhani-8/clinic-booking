import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { ActivityLogsController } from './activity-logs.controller.js';
import { ACTIVITY_LOGGER } from './activity-logger.tokens.js';
import { MongooseActivityLogger } from './mongoose-activity-logger.js';

@Module({
  imports: [DatabaseModule],
  controllers: [ActivityLogsController],
  providers: [
    MongooseActivityLogger,
    { provide: ACTIVITY_LOGGER, useExisting: MongooseActivityLogger },
  ],
  exports: [ACTIVITY_LOGGER],
})
export class ActivityLogsModule {}
