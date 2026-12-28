import { IsEnum, IsIn, IsOptional } from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto.js';
import { UserRole } from '../../database/entities/user.entity.js';

export const USER_SORT_FIELDS = ['id', 'name', 'email', 'role'] as const;
export type UserSortField = (typeof USER_SORT_FIELDS)[number];

export class UsersQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsIn(USER_SORT_FIELDS)
  sortBy: UserSortField = 'id';

  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;
}
