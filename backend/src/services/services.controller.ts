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
import { UserRole } from '../database/entities/user.entity.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { CreateServiceDto } from './dto/create-service.dto.js';
import { ServicesQueryDto } from './dto/services-query.dto.js';
import { UpdateServiceDto } from './dto/update-service.dto.js';
import { ServicesService } from './services.service.js';

@Controller('services')
export class ServicesController {
  constructor(private readonly servicesService: ServicesService) {}

  @Get()
  findAll(@Query() query: ServicesQueryDto) {
    return this.servicesService.findAll(query);
  }

  @Get(':id')
  findById(@Param('id', ParseIntPipe) id: number) {
    return this.servicesService.findById(id);
  }

  @Post()
  @Roles(UserRole.ADMIN)
  create(@Body() input: CreateServiceDto) {
    return this.servicesService.create(input);
  }

  @Patch(':id')
  @Roles(UserRole.ADMIN)
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() input: UpdateServiceDto,
  ) {
    return this.servicesService.update(id, input);
  }

  @Delete(':id')
  @Roles(UserRole.ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  delete(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.servicesService.delete(id);
  }
}
