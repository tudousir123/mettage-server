import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SafetyReportEntity } from './entities/safety-report.entity';
import { UserBlockEntity } from './entities/user-block.entity';
import { SafetyController } from './safety.controller';
import { SafetyService } from './safety.service';

@Module({
  imports: [TypeOrmModule.forFeature([SafetyReportEntity, UserBlockEntity])],
  controllers: [SafetyController],
  providers: [SafetyService],
  exports: [SafetyService, TypeOrmModule],
})
export class SafetyModule {}
