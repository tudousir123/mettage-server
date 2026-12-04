import {
  Body,
  Controller,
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
  CreateSpotReviewDto,
  SpotReviewsQueryDto,
} from './dto/spot-review.dto';
import { CreateSpotDto, SpotQueryDto } from './dto/spot.dto';
import { MapService } from './map.service';

@ApiTags('Map')
@Controller({ path: 'map/spots', version: '1' })
export class MapController {
  constructor(private readonly service: MapService) {}

  @Get()
  @UseGuards(OptionalJwtAuthGuard)
  @ApiOperation({ summary: 'Query nearby or curated pet-friendly spots' })
  find(
    @Query() query: SpotQueryDto,
    @Request() req: Partial<RequestWithUser<JwtPayloadType>>,
  ) {
    return this.service.find(query, req.user ? Number(req.user.id) : undefined);
  }

  @Post()
  @ApiBearerAuth()
  @UseGuards(AuthGuard('jwt'))
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Submit a community pet-friendly spot' })
  create(
    @Body() dto: CreateSpotDto,
    @Request() req: RequestWithUser<JwtPayloadType>,
  ) {
    return this.service.create(Number(req.user.id), dto);
  }

  @Get(':spotId/reviews')
  @UseGuards(OptionalJwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'List reviews for a pet-friendly spot' })
  @ApiOkResponse({ description: 'Review summary and cursor-paginated reviews' })
  listReviews(
    @Param('spotId', ParseUUIDPipe) spotId: string,
    @Query() query: SpotReviewsQueryDto,
    @Request() req: Partial<RequestWithUser<JwtPayloadType>>,
  ) {
    return this.service.listReviews(
      spotId,
      query,
      req.user ? Number(req.user.id) : undefined,
    );
  }

  @Post(':spotId/reviews')
  @ApiBearerAuth()
  @UseGuards(AuthGuard('jwt'))
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a review for a pet-friendly spot' })
  @ApiCreatedResponse({ description: 'Created review and updated summary' })
  createReview(
    @Param('spotId', ParseUUIDPipe) spotId: string,
    @Body() dto: CreateSpotReviewDto,
    @Request() req: RequestWithUser<JwtPayloadType>,
  ) {
    return this.service.createReview(spotId, Number(req.user.id), dto);
  }
}
