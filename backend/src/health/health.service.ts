import { Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { DataSource } from 'typeorm';
import type { Connection } from 'mongoose';

export type HealthResult = {
  status: 'ok' | 'error';
  databases: {
    postgres: 'up' | 'down';
    mongodb: 'up' | 'down';
  };
};

@Injectable()
export class HealthService {
  private postgresInitialization?: Promise<DataSource>;

  constructor(
    private readonly dataSource: DataSource,
    @InjectConnection() private readonly connection: Connection,
  ) {}

  async check(): Promise<HealthResult> {
    const [postgresUp, mongodbUp] = await Promise.all([
      this.checkPostgres(),
      this.checkMongo(),
    ]);

    return {
      status: postgresUp && mongodbUp ? 'ok' : 'error',
      databases: {
        postgres: postgresUp ? 'up' : 'down',
        mongodb: mongodbUp ? 'up' : 'down',
      },
    };
  }

  private async checkPostgres(): Promise<boolean> {
    try {
      if (!this.dataSource.isInitialized) {
        this.postgresInitialization ??= this.dataSource
          .initialize()
          .finally(() => {
            this.postgresInitialization = undefined;
          });
        await this.postgresInitialization;
      }
      await this.dataSource.query('SELECT 1');
      return true;
    } catch {
      return false;
    }
  }

  private async checkMongo(): Promise<boolean> {
    const database = this.connection.db;
    if (!database) {
      return false;
    }

    try {
      await database.admin().ping();
      return true;
    } catch {
      return false;
    }
  }
}
