import { Inject, Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { DataSource } from 'typeorm';
import { AllConfigType } from '../config/config.type';
import { REDIS_CLIENT } from '../redis/redis.module';

@Injectable()
export class HomeService {
  constructor(
    private readonly configService: ConfigService<AllConfigType>,
    @Optional() private readonly dataSource?: DataSource,
    @Optional() @Inject(REDIS_CLIENT) private readonly redisClient?: Redis,
  ) {}

  appInfo() {
    return { name: this.configService.get('app.name', { infer: true }) };
  }

  async healthCheck() {
    let postgres = 'down';
    let redis = 'down';

    try {
      if (this.dataSource?.isInitialized) {
        await this.dataSource.query('SELECT 1');
        postgres = 'up';
      }
    } catch {
      postgres = 'down';
    }

    try {
      if (this.redisClient) {
        if (this.redisClient.status === 'wait') {
          await this.redisClient.connect();
        }
        const pong = await this.redisClient.ping();
        redis = pong === 'PONG' ? 'up' : 'down';
      }
    } catch {
      redis = 'down';
    }

    return {
      status: postgres === 'up' && redis === 'up' ? 'ok' : 'degraded',
      postgres,
      redis,
    };
  }
}
