import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { DateTime } from 'luxon';
import { ActivityLog } from '../database/schemas/activity-log.schema.js';
import { paginatedResult } from '../common/pagination.js';
import type { ActivityLogQueryDto } from '../appointments/dto/activity-log-query.dto.js';
import type {
  ActivityLogRecord,
  ActivityLogsRepository,
} from './activity-logger.interfaces.js';

@Injectable()
export class MongooseActivityLogger implements ActivityLogsRepository {
  constructor(
    @InjectModel(ActivityLog.name)
    private readonly activityLogs: Model<ActivityLog>,
  ) {}

  async record(entry: ActivityLogRecord): Promise<void> {
    await this.activityLogs.create(entry);
  }

  async findAll(query: ActivityLogQueryDto) {
    const filter: Record<string, unknown> = {};
    if (query.action) {
      filter.action = query.action;
    }
    if (query.userId !== undefined) {
      filter.userId = query.userId;
    }
    if (query.dateFrom || query.dateTo) {
      const createdAt: Record<string, Date> = {};
      if (query.dateFrom) {
        createdAt.$gte = new Date(query.dateFrom);
      }
      if (query.dateTo) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(query.dateTo)) {
          createdAt.$lt = DateTime.fromISO(query.dateTo, { zone: 'UTC' })
            .plus({ days: 1 })
            .toJSDate();
        } else {
          createdAt.$lte = new Date(query.dateTo);
        }
      }
      filter.createdAt = createdAt;
    }

    const [data, total] = await Promise.all([
      this.activityLogs
        .find(filter)
        .sort({ createdAt: -1 })
        .skip((query.page - 1) * query.limit)
        .limit(query.limit)
        .lean()
        .exec(),
      this.activityLogs.countDocuments(filter).exec(),
    ]);
    return paginatedResult(query, data, total);
  }
}
