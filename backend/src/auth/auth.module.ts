import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '../database/entities/user.entity.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { PASSWORD_HASHER, USERS_REPOSITORY } from './auth.tokens.js';
import { JwtAuthGuard } from './guards/jwt-auth.guard.js';
import { RolesGuard } from './guards/roles.guard.js';
import { Argon2PasswordHasher } from './password-hasher/argon2-password-hasher.js';
import { TypeOrmUsersRepository } from './users/typeorm-users.repository.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([User]),
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret: configService.getOrThrow<string>('JWT_SECRET'),
        signOptions: { algorithm: 'HS256' as const, expiresIn: '1h' as const },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    JwtAuthGuard,
    RolesGuard,
    { provide: PASSWORD_HASHER, useClass: Argon2PasswordHasher },
    { provide: USERS_REPOSITORY, useClass: TypeOrmUsersRepository },
  ],
  exports: [JwtAuthGuard, RolesGuard, PASSWORD_HASHER],
})
export class AuthModule {}
