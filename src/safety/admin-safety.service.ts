import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, IsNull, Repository } from 'typeorm';
import { isUUID } from 'class-validator';
import { CommentEntity } from '../interactions/entities/comment.entity';
import { softDeleteComment } from '../interactions/soft-delete-comment.helper';
import { PostEntity } from '../posts/entities/post.entity';
import { ReviewSafetyReportDto } from './dto/admin-safety.dto';
import {
  ReportStatus,
  ReportTargetType,
  SafetyReportEntity,
} from './entities/safety-report.entity';

@Injectable()
export class AdminSafetyService {
  constructor(
    @InjectRepository(SafetyReportEntity)
    private readonly reportRepo: Repository<SafetyReportEntity>,
    private readonly dataSource: DataSource,
  ) {}

  listReports(status?: ReportStatus): Promise<SafetyReportEntity[]> {
    return this.reportRepo.find({
      where: status ? { status } : {},
      order: { createdAt: 'DESC' },
    });
  }

  reviewReport(
    reportId: string,
    adminUserId: number,
    dto: ReviewSafetyReportDto,
  ): Promise<SafetyReportEntity> {
    return this.dataSource.transaction(async (manager) => {
      const report = await manager.findOne(SafetyReportEntity, {
        where: { id: reportId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!report) {
        throw new NotFoundException('Report not found');
      }

      if (dto.hideTarget && isUUID(report.targetId)) {
        if (report.targetType === ReportTargetType.POST) {
          await manager.softDelete(PostEntity, {
            id: report.targetId,
            deletedAt: IsNull(),
          });
        } else if (report.targetType === ReportTargetType.COMMENT) {
          const comment = await manager.findOneBy(CommentEntity, {
            id: report.targetId,
          });
          if (comment) {
            await softDeleteComment(manager, comment.postId, comment.id);
          }
        }
      }

      report.status = dto.status;
      if (dto.resolutionNote !== undefined) {
        report.resolutionNote = dto.resolutionNote;
      }
      report.reviewedByUserId = adminUserId;
      report.reviewedAt = new Date();
      return manager.save(report);
    });
  }
}
