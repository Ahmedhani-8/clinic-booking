import { Controller, Get, Query } from '@nestjs/common';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { UserRole } from '../database/entities/user.entity.js';
import { ActivityLogQueryDto } from '../appointments/dto/activity-log-query.dto.js';
import { ACTIVITY_LOGGER } from './activity-logger.tokens.js';
import { Inject } from '@nestjs/common';
import type { ActivityLogger } from '../appointments/appointments.interfaces.js';

@Controller('activity-logs')
@Roles(UserRole.ADMIN)
export class ActivityLogsController {
  constructor(
    @Inject(ACTIVITY_LOGGER)
    private readonly activityLogger: ActivityLogger,
  ) {}

  @Get()
  findAll(@Query() query: ActivityLogQueryDto) {
    return this.activityLogger.findAll(query);
  }
}
