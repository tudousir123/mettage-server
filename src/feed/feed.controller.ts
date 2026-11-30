import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { JwtPayloadType } from '../auth/strategies/types/jwt-payload.type';
import { OptionalJwtAuthGuard } from '../common/guards/optional-jwt-auth.guard';
import type { RequestWithUser } from '../utils/types/request-with-user.type';
import {
  DiscoverQueryDto,
  FollowingFeedQueryDto,
  RecommendedFeedQueryDto,
} from './dto/feed.dto';
import { FeedService } from './feed.service';

@ApiTags('Feed & Discover')
@Controller({
  version: '1',
})
export class FeedController {
  constructor(private readonly feedService: FeedService) {}

  @ApiBearerAuth()
  @UseGuards(OptionalJwtAuthGuard)
  @Get('feed/recommended')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Recommended public feed (guest-accessible, cursor paginated)',
  })
  @ApiOkResponse({ description: 'Cursor-paginated public posts' })
  getRecommended(
    @Query() query: RecommendedFeedQueryDto,
    @Request() req: Partial<RequestWithUser<JwtPayloadType>>,
  ) {
    const viewerUserId = req.user ? Number(req.user.id) : null;
    return this.feedService.getRecommended(viewerUserId, query);
  }

  @ApiBearerAuth()
  @UseGuards(AuthGuard('jwt'))
  @Get('feed/following')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Following feed from the perspective of a specified owned petId',
  })
  @ApiOkResponse({ description: 'Cursor-paginated posts from followed pets' })
  getFollowing(
    @Query() query: FollowingFeedQueryDto,
    @Request() req: RequestWithUser<JwtPayloadType>,
  ) {
    return this.feedService.getFollowing(Number(req.user.id), query);
  }

  @ApiBearerAuth()
  @UseGuards(OptionalJwtAuthGuard)
  @Get('discover')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Discover popular pets and public posts by keyword & species',
  })
  @ApiOkResponse({ description: 'Matching pets and cursor-paginated posts' })
  discover(
    @Query() query: DiscoverQueryDto,
    @Request() req: Partial<RequestWithUser<JwtPayloadType>>,
  ) {
    const viewerUserId = req.user ? Number(req.user.id) : null;
    return this.feedService.discover(viewerUserId, query);
  }
}
