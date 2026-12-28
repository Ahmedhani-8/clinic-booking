import 'reflect-metadata';
import 'dotenv/config';
import { DataSource } from 'typeorm';
import { DATABASE_ENTITIES } from './entities.js';

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is required to run TypeORM migrations');
}

export default new DataSource({
  type: 'postgres',
  url: process.env.DATABASE_URL,
  entities: DATABASE_ENTITIES,
  migrations: ['src/database/migrations/*.{ts,js}'],
  synchronize: false,
});
