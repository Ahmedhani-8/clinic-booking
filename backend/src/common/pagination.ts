import type { PaginationQueryDto } from './dto/pagination-query.dto.js';

export interface PageMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface PaginatedResult<T> {
  data: T[];
  meta: PageMeta;
}

export const pageMeta = (
  query: PaginationQueryDto,
  total: number,
): PageMeta => ({
  page: query.page,
  limit: query.limit,
  total,
  totalPages: Math.ceil(total / query.limit),
});

export const paginatedResult = <T>(
  query: PaginationQueryDto,
  data: T[],
  total: number,
): PaginatedResult<T> => ({
  data,
  meta: pageMeta(query, total),
});
