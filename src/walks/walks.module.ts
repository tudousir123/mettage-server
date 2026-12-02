import { Module } from '@nestjs/common';
import { PostsModule } from '../posts/posts.module';
import { SafetyModule } from '../safety/safety.module';
import { WalksController } from './walks.controller';
import { WalksService } from './walks.service';
@Module({
  imports: [PostsModule, SafetyModule],
  controllers: [WalksController],
  providers: [WalksService],
})
export class WalksModule {}
