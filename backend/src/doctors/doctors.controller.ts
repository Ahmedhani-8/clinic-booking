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
} from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { UserRole } from '../database/entities/user.entity.js';
import { CreateDoctorDto } from './dto/create-doctor.dto.js';
import { DoctorsQueryDto } from './dto/doctors-query.dto.js';
import { UpdateDoctorDto } from './dto/update-doctor.dto.js';
import { DoctorsService } from './doctors.service.js';

@Controller('doctors')
export class DoctorsController {
  constructor(private readonly doctorsService: DoctorsService) {}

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
