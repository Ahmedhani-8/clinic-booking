import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { UserRole } from '../database/entities/user.entity.js';
import { AppointmentQueryDto } from './dto/appointment-query.dto.js';
import { AppointmentStatusDto } from './dto/appointment-status.dto.js';
import { CreateAppointmentDto } from './dto/create-appointment.dto.js';
import { QuoteAppointmentDto } from './dto/quote-appointment.dto.js';
import { RescheduleAppointmentDto } from './dto/reschedule-appointment.dto.js';
import { AppointmentsService } from './appointments.service.js';

@Controller('appointments')
export class AppointmentsController {
  constructor(private readonly appointmentsService: AppointmentsService) {}

  @Post('quote')
  @Roles(UserRole.USER)
  @HttpCode(HttpStatus.OK)
  quote(@Body() input: QuoteAppointmentDto) {
    return this.appointmentsService.quote(input);
  }

  @Post()
  @Roles(UserRole.USER)
  create(
    @Body() input: CreateAppointmentDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.appointmentsService.create(input, actor);
  }

  @Get()
  findAll(
    @Query() query: AppointmentQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.appointmentsService.findAll(query, actor);
  }

  @Get(':id/invoice')
  findInvoice(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.appointmentsService.findInvoice(id, actor);
  }

  @Get(':id')
  findById(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.appointmentsService.findById(id, actor);
  }

  @Patch(':id/reschedule')
  @Roles(UserRole.USER)
  reschedule(
    @Param('id', ParseIntPipe) id: number,
    @Body() input: RescheduleAppointmentDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.appointmentsService.reschedule(id, input, actor);
  }

  @Patch(':id/cancel')
  cancel(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.appointmentsService.cancel(id, actor);
  }

  @Patch(':id/status')
  @Roles(UserRole.STAFF, UserRole.ADMIN)
  changeStatus(
    @Param('id', ParseIntPipe) id: number,
    @Body() input: AppointmentStatusDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.appointmentsService.changeStatus(id, input, actor);
  }
}
