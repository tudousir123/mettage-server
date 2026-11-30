import { CommentEntity } from '../interactions/entities/comment.entity';
import { PostEntity } from '../posts/entities/post.entity';
import { AdminSafetyController } from './admin-safety.controller';
import { AdminSafetyService } from './admin-safety.service';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SafetyReportEntity } from './entities/safety-report.entity';
import { UserBlockEntity } from './entities/user-block.entity';
import { SafetyController } from './safety.controller';
import { SafetyService } from './safety.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      SafetyReportEntity,
      UserBlockEntity,
      PostEntity,
      CommentEntity,
    ]),
  ],
  controllers: [SafetyController, AdminSafetyController],
  providers: [SafetyService, AdminSafetyService],
  exports: [SafetyService, TypeOrmModule],
})
export class SafetyModule {}
