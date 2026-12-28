import { IsEmail, IsIn, IsString, MaxLength, MinLength } from 'class-validator';
import { UserRole } from '../../database/entities/user.entity.js';

const MANAGED_USER_ROLES = [UserRole.USER, UserRole.ADMIN];

export class CreateUserDto {
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name: string;

  @IsEmail()
  @MaxLength(254)
  email: string;

  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password: string;

  @IsIn(MANAGED_USER_ROLES)
  role: UserRole;
}
