import type { ActivityLogQueryDto } from '../appointments/dto/activity-log-query.dto.js';
import type {
  ActivityLogRecord,
  ActivityLogger,
} from '../appointments/appointments.interfaces.js';

export type { ActivityLogRecord, ActivityLogger };

export interface ActivityLogsRepository extends ActivityLogger {
  findAll(query: ActivityLogQueryDto): ReturnType<ActivityLogger['findAll']>;
}
