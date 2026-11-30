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
  CreatePetDto,
  PetDetailQueryDto,
  PetTimelineQueryDto,
  UpdatePetDto,
} from './dto/pet.dto';
import { PetsService } from './pets.service';

@ApiTags('Pets')
@Controller({
  path: 'pets',
  version: '1',
})
export class PetsController {
  constructor(private readonly petsService: PetsService) {}

  @ApiBearerAuth()
  @UseGuards(AuthGuard('jwt'))
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Create a pet profile (only nickname is mandatory)',
  })
  @ApiCreatedResponse({ description: 'Pet profile created' })
  create(
    @Request() req: RequestWithUser<JwtPayloadType>,
    @Body() dto: CreatePetDto,
  ) {
    return this.petsService.create(Number(req.user.id), dto);
  }

  @ApiBearerAuth()
  @UseGuards(AuthGuard('jwt'))
  @Get('mine')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'List all pets owned by the current user' })
  @ApiOkResponse({ description: 'Array of owned pets' })
  findMine(@Request() req: RequestWithUser<JwtPayloadType>) {
    return this.petsService.findMine(Number(req.user.id));
  }

  @ApiBearerAuth()
  @UseGuards(OptionalJwtAuthGuard)
  @Get(':petId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get pet profile detail & stats' })
  @ApiOkResponse({ description: 'Pet detail with postCount and isFollowing' })
  findDetail(
    @Param('petId', ParseUUIDPipe) petId: string,
    @Query() query: PetDetailQueryDto,
    @Request() req: Partial<RequestWithUser<JwtPayloadType>>,
  ) {
    const viewerUserId = req.user ? Number(req.user.id) : null;
    return this.petsService.findDetail(petId, viewerUserId, query.viewerPetId);
  }

  @ApiBearerAuth()
  @UseGuards(AuthGuard('jwt'))
  @Patch(':petId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Update pet profile (owner only)' })
  @ApiOkResponse({ description: 'Updated pet profile' })
  update(
    @Param('petId', ParseUUIDPipe) petId: string,
    @Request() req: RequestWithUser<JwtPayloadType>,
    @Body() dto: UpdatePetDto,
  ) {
    return this.petsService.update(petId, Number(req.user.id), dto);
  }

  @ApiBearerAuth()
  @UseGuards(AuthGuard('jwt'))
  @Delete(':petId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Soft-delete a pet profile (owner only)' })
  remove(
    @Param('petId', ParseUUIDPipe) petId: string,
    @Request() req: RequestWithUser<JwtPayloadType>,
  ): Promise<void> {
    return this.petsService.remove(petId, Number(req.user.id));
  }

  @ApiBearerAuth()
  @UseGuards(OptionalJwtAuthGuard)
  @Get(':petId/timeline')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Get pet timeline posts (owner sees all/public/private; guests/others always receive public only)',
  })
  @ApiOkResponse({ description: 'Cursor-paginated timeline posts' })
  getTimeline(
    @Param('petId', ParseUUIDPipe) petId: string,
    @Query() query: PetTimelineQueryDto,
    @Request() req: Partial<RequestWithUser<JwtPayloadType>>,
  ) {
    const viewerUserId = req.user ? Number(req.user.id) : null;
    return this.petsService.getTimeline(petId, viewerUserId, query);
  }
}
