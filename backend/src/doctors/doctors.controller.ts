import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Put,
} from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { UserRole } from '../database/entities/user.entity.js';
import { CreateDoctorDto } from './dto/create-doctor.dto.js';
import { DoctorsQueryDto } from './dto/doctors-query.dto.js';
import { UpdateDoctorDto } from './dto/update-doctor.dto.js';
import { DoctorsService } from './doctors.service.js';
import { DoctorSchedulingService } from './doctor-scheduling.service.js';
import { ReplaceScheduleDto } from './dto/replace-schedule.dto.js';
import { CreateLeaveDto } from './dto/create-leave.dto.js';
import { SlotsQueryDto } from './dto/slots-query.dto.js';

@Controller('doctors')
export class DoctorsController {
  constructor(
    private readonly doctorsService: DoctorsService,
    private readonly schedulingService: DoctorSchedulingService,
  ) {}

  @Get('me')
  @Roles(UserRole.STAFF)
  findMine(@CurrentUser() user: AuthenticatedUser) {
    return this.doctorsService.findMine(user);
  }

  @Get()
  findAll(
    @Query() query: DoctorsQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.doctorsService.findAll(query, user);
  }

  @Get(':id')
  findById(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.doctorsService.findById(id, user);
  }

  @Get(':id/schedule')
  getSchedule(@Param('id', ParseIntPipe) id: number) {
    return this.schedulingService.getSchedule(id);
  }

  @Put(':id/schedule')
  replaceSchedule(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
    @Body() input: ReplaceScheduleDto,
  ) {
    return this.schedulingService.replaceSchedule(id, actor, input);
  }

  @Get(':id/leaves')
  getLeaves(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.schedulingService.getLeaves(id, actor);
  }

  @Post(':id/leaves')
  createLeave(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
    @Body() input: CreateLeaveDto,
  ) {
    return this.schedulingService.createLeave(id, actor, input);
  }

  @Delete(':id/leaves/:leaveId')
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteLeave(
    @Param('id', ParseIntPipe) id: number,
    @Param('leaveId', ParseIntPipe) leaveId: number,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<void> {
    return this.schedulingService.deleteLeave(id, leaveId, actor);
  }

  @Get(':id/slots')
  getSlots(
    @Param('id', ParseIntPipe) id: number,
    @Query() query: SlotsQueryDto,
  ) {
    return this.schedulingService.getSlots(id, query);
  }

  @Post()
  @Roles(UserRole.ADMIN)
  create(@Body() input: CreateDoctorDto) {
    return this.doctorsService.create(input);
  }

  @Patch(':id')
  @Roles(UserRole.ADMIN)
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() input: UpdateDoctorDto,
  ) {
    return this.doctorsService.update(id, input);
  }

  @Delete(':id')
  @Roles(UserRole.ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  delete(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.doctorsService.delete(id);
  }
}
