import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles } from '../roles/roles.decorator';
import { RoleEnum } from '../roles/roles.enum';
import { RolesGuard } from '../roles/roles.guard';
import { AdminSafetyService } from './admin-safety.service';
import {
  ListSafetyReportsDto,
  ReviewSafetyReportDto,
} from './dto/admin-safety.dto';

@ApiTags('Safety Admin')
@ApiBearerAuth()
@Roles(RoleEnum.admin)
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Controller({ path: 'admin/safety', version: '1' })
export class AdminSafetyController {
  constructor(private readonly adminSafetyService: AdminSafetyService) {}

  @Get('reports')
  listReports(@Query() query: ListSafetyReportsDto) {
    return this.adminSafetyService.listReports(query.status);
  }

  @Patch('reports/:reportId')
  reviewReport(
    @Param('reportId', ParseUUIDPipe) reportId: string,
    @Body() dto: ReviewSafetyReportDto,
    @Req() req: { user: { id: number } },
  ) {
    return this.adminSafetyService.reviewReport(
      reportId,
      Number(req.user.id),
      dto,
    );
  }
}
