import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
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
  CreatePostDto,
  PostDetailQueryDto,
  UpdatePostDto,
} from './dto/post.dto';
import { PostsService } from './posts.service';

@ApiTags('Posts')
@Controller({
  path: 'posts',
  version: '1',
})
export class PostsController {
  constructor(private readonly postsService: PostsService) {}

  @ApiBearerAuth()
  @UseGuards(AuthGuard('jwt'))
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary:
      'Publish a post under authorPetId with visibility and linkedPetIds',
  })
  @ApiCreatedResponse({ description: 'Created post' })
  create(
    @Request() req: RequestWithUser<JwtPayloadType>,
    @Body() dto: CreatePostDto,
  ) {
    return this.postsService.create(Number(req.user.id), dto);
  }

  @ApiBearerAuth()
  @UseGuards(OptionalJwtAuthGuard)
  @Get(':postId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Get post detail (private posts restricted to owner)',
  })
  @ApiOkResponse({ description: 'Hydrated post' })
  findDetail(
    @Param('postId', ParseUUIDPipe) postId: string,
    @Query() query: PostDetailQueryDto,
    @Request() req: Partial<RequestWithUser<JwtPayloadType>>,
  ) {
    const viewerUserId = req.user ? Number(req.user.id) : null;
    return this.postsService.findDetail(
      postId,
      viewerUserId,
      query.viewerPetId,
    );
  }

  @ApiBearerAuth()
  @UseGuards(AuthGuard('jwt'))
  @Patch(':postId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Edit post content, visibility, location, or linked pets',
  })
  @ApiOkResponse({ description: 'Updated post' })
  update(
    @Param('postId', ParseUUIDPipe) postId: string,
    @Request() req: RequestWithUser<JwtPayloadType>,
    @Body() dto: UpdatePostDto,
  ) {
    return this.postsService.update(postId, Number(req.user.id), dto);
  }

  @ApiBearerAuth()
  @UseGuards(AuthGuard('jwt'))
  @Delete(':postId/pets/:petId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      'Unlink a pet from a post timeline without deleting the post or other pets links',
  })
  unlinkPet(
    @Param('postId', ParseUUIDPipe) postId: string,
    @Param('petId', ParseUUIDPipe) petId: string,
    @Request() req: RequestWithUser<JwtPayloadType>,
  ): Promise<void> {
    return this.postsService.unlinkPet(postId, petId, Number(req.user.id));
  }

  @ApiBearerAuth()
  @UseGuards(AuthGuard('jwt'))
  @Delete(':postId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Soft-delete a post (owner only)' })
  remove(
    @Param('postId', ParseUUIDPipe) postId: string,
    @Request() req: RequestWithUser<JwtPayloadType>,
  ): Promise<void> {
    return this.postsService.remove(postId, Number(req.user.id));
  }
}
