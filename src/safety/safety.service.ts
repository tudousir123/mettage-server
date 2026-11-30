import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { BlockUserDto, CreateReportDto } from './dto/safety.dto';
import { SafetyReportEntity } from './entities/safety-report.entity';
import { UserBlockEntity } from './entities/user-block.entity';

@Injectable()
export class SafetyService {
  constructor(
    @InjectRepository(SafetyReportEntity)
    private readonly reportRepo: Repository<SafetyReportEntity>,
    @InjectRepository(UserBlockEntity)
    private readonly blockRepo: Repository<UserBlockEntity>,
  ) {}

  async createReport(
    reporterUserId: number,
    dto: CreateReportDto,
  ): Promise<SafetyReportEntity> {
    const report = this.reportRepo.create({
      reporterUserId,
      targetType: dto.targetType,
      targetId: dto.targetId,
      reason: dto.reason.trim(),
      details: dto.details?.trim() ?? '',
    });
    return this.reportRepo.save(report);
  }

  async blockUser(
    blockerUserId: number,
    dto: BlockUserDto,
  ): Promise<UserBlockEntity> {
    if (blockerUserId === dto.blockedUserId) {
      throw new BadRequestException('Cannot block yourself');
    }

    const existing = await this.blockRepo.findOne({
      where: { blockerUserId, blockedUserId: dto.blockedUserId },
    });
    if (existing) {
      return existing;
    }

    const entity = this.blockRepo.create({
      blockerUserId,
      blockedUserId: dto.blockedUserId,
    });
    return this.blockRepo.save(entity);
  }

  async unblockUser(
    blockerUserId: number,
    blockedUserId: number,
  ): Promise<void> {
    await this.blockRepo.delete({ blockerUserId, blockedUserId });
  }

  async listBlockedUsers(blockerUserId: number): Promise<UserBlockEntity[]> {
    return this.blockRepo.find({
      where: { blockerUserId },
      order: { createdAt: 'DESC' },
    });
  }

  async getBlockedUserIds(blockerUserId?: number | null): Promise<number[]> {
    if (!blockerUserId) {
      return [];
    }
    const rows = await this.blockRepo.find({
      where: { blockerUserId },
      select: ['blockedUserId'],
    });
    return rows.map((row) => row.blockedUserId);
  }
}
