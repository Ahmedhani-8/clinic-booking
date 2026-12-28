import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { MongooseError } from 'mongoose';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DATABASE_ENTITIES } from './entities.js';
import {
  createRuntimeTypeOrmOptions,
  initializePostgresDataSource,
} from './typeorm-options.js';
import {
  ActivityLog,
  ActivityLogSchema,
} from './schemas/activity-log.schema.js';
import {
  Notification,
  NotificationSchema,
} from './schemas/notification.schema.js';
import { Preference, PreferenceSchema } from './schemas/preference.schema.js';

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) =>
        createRuntimeTypeOrmOptions(
          configService.getOrThrow<string>('DATABASE_URL'),
        ),
      dataSourceFactory: initializePostgresDataSource,
    }),
    TypeOrmModule.forFeature(DATABASE_ENTITIES),
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        uri: configService.getOrThrow<string>('MONGODB_URI'),
        retryAttempts: 3,
        retryDelay: 1_000,
        connectionErrorFactory: () =>
          new MongooseError(
            'MongoDB connection failed during application startup',
          ),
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
