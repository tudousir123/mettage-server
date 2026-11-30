import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
  Request,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { JwtPayloadType } from '../auth/strategies/types/jwt-payload.type';
import type { RequestWithUser } from '../utils/types/request-with-user.type';
import { BlockUserDto, CreateReportDto } from './dto/safety.dto';
import { SafetyService } from './safety.service';

@ApiTags('Safety')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'))
@Controller({
  path: 'safety',
  version: '1',
})
export class SafetyController {
  constructor(private readonly safetyService: SafetyService) {}

  @Post('reports')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Report inappropriate post, comment, pet, or user' })
  @ApiCreatedResponse({ description: 'Safety report recorded' })
  createReport(
    @Request() req: RequestWithUser<JwtPayloadType>,
    @Body() dto: CreateReportDto,
  ) {
    return this.safetyService.createReport(Number(req.user.id), dto);
  }

  @Post('blocks')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Block a user so their content is hidden immediately',
  })
  @ApiCreatedResponse({ description: 'User blocked' })
  blockUser(
    @Request() req: RequestWithUser<JwtPayloadType>,
    @Body() dto: BlockUserDto,
  ) {
    return this.safetyService.blockUser(Number(req.user.id), dto);
  }

  @Delete('blocks/:blockedUserId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Unblock a previously blocked user' })
  unblockUser(
    @Request() req: RequestWithUser<JwtPayloadType>,
    @Param('blockedUserId', ParseIntPipe) blockedUserId: number,
  ): Promise<void> {
    return this.safetyService.unblockUser(Number(req.user.id), blockedUserId);
  }

  @Get('blocks')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'List blocked user IDs for the current user' })
  @ApiOkResponse({ description: 'List of user block records' })
  listBlocks(@Request() req: RequestWithUser<JwtPayloadType>) {
    return this.safetyService.listBlockedUsers(Number(req.user.id));
  }
}
