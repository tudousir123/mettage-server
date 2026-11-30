import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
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
import { OptionalJwtAuthGuard } from '../common/guards/optional-jwt-auth.guard';
import type { RequestWithUser } from '../utils/types/request-with-user.type';
import {
  CommentsQueryDto,
  CreateCommentDto,
  ToggleFollowDto,
  ToggleLikeDto,
} from './dto/interactions.dto';
import { InteractionsService } from './interactions.service';

@ApiTags('Interactions')
@Controller({
  version: '1',
})
export class InteractionsController {
  constructor(private readonly interactionsService: InteractionsService) {}

  @ApiBearerAuth()
  @UseGuards(AuthGuard('jwt'))
  @Post('posts/:postId/like')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Toggle like on a post under a pet identity' })
  @ApiOkResponse({ description: '{ liked, likeCount }' })
  toggleLike(
    @Param('postId', ParseUUIDPipe) postId: string,
    @Request() req: RequestWithUser<JwtPayloadType>,
    @Body() dto: ToggleLikeDto,
  ) {
    return this.interactionsService.toggleLike(
      postId,
      Number(req.user.id),
      dto,
    );
  }

  @ApiBearerAuth()
  @UseGuards(OptionalJwtAuthGuard)
  @Get('posts/:postId/comments')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'List comments on a post (cursor paginated)' })
  @ApiOkResponse({ description: 'Cursor-paginated hydrated comments' })
  listComments(
    @Param('postId', ParseUUIDPipe) postId: string,
    @Query() query: CommentsQueryDto,
    @Request() req: Partial<RequestWithUser<JwtPayloadType>>,
  ) {
    const viewerUserId = req.user ? Number(req.user.id) : null;
    return this.interactionsService.listComments(postId, viewerUserId, query);
  }

  @ApiBearerAuth()
  @UseGuards(AuthGuard('jwt'))
  @Post('posts/:postId/comments')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Add a comment on a post under a pet identity' })
  @ApiCreatedResponse({ description: 'Hydrated comment' })
  addComment(
    @Param('postId', ParseUUIDPipe) postId: string,
    @Request() req: RequestWithUser<JwtPayloadType>,
    @Body() dto: CreateCommentDto,
  ) {
    return this.interactionsService.addComment(
      postId,
      Number(req.user.id),
      dto,
    );
  }

  @ApiBearerAuth()
  @UseGuards(AuthGuard('jwt'))
  @Delete('posts/:postId/comments/:commentId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Delete a comment (allowed for comment author or post owner)',
  })
  deleteComment(
    @Param('postId', ParseUUIDPipe) postId: string,
    @Param('commentId', ParseUUIDPipe) commentId: string,
    @Request() req: RequestWithUser<JwtPayloadType>,
  ): Promise<void> {
    return this.interactionsService.deleteComment(
      postId,
      commentId,
      Number(req.user.id),
    );
  }

  @ApiBearerAuth()
  @UseGuards(AuthGuard('jwt'))
  @Post('pets/:targetPetId/follow')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Follow or unfollow a pet under followerPetId' })
  @ApiOkResponse({
    description: '{ following, followerCount, followingCount }',
  })
  toggleFollow(
    @Param('targetPetId', ParseUUIDPipe) targetPetId: string,
    @Request() req: RequestWithUser<JwtPayloadType>,
    @Body() dto: ToggleFollowDto,
  ) {
    return this.interactionsService.toggleFollow(
      targetPetId,
      Number(req.user.id),
      dto,
    );
  }
}
