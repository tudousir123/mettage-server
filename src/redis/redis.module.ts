import { Global, Inject, Module, OnModuleDestroy } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { AllConfigType } from '../config/config.type';

export const REDIS_CLIENT = 'REDIS_CLIENT';

@Global()
@Module({
  imports: [ConfigModule],
  providers: [
    {
      provide: REDIS_CLIENT,
      inject: [ConfigService],
      useFactory: (configService: ConfigService<AllConfigType>) => {
        const host =
          configService.get('redis.host', { infer: true }) ?? '127.0.0.1';
        const port = configService.get('redis.port', { infer: true }) ?? 6379;
        const password = configService.get('redis.password', { infer: true });
        const db = configService.get('redis.db', { infer: true }) ?? 0;

        return new Redis({
          host,
          port,
          password: password || undefined,
          db,
          lazyConnect: true,
          maxRetriesPerRequest: 3,
        });
      },
    },
  ],
  exports: [REDIS_CLIENT],
})
export class RedisModule implements OnModuleDestroy {
  constructor(@Inject(REDIS_CLIENT) private readonly redisClient: Redis) {}

  async onModuleDestroy(): Promise<void> {
    if (this.redisClient.status !== 'end') {
      await this.redisClient.quit().catch(() => {
        this.redisClient.disconnect();
      });
    }
  }
}
