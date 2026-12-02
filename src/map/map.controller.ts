import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { OptionalJwtAuthGuard } from '../common/guards/optional-jwt-auth.guard';
import type { JwtPayloadType } from '../auth/strategies/types/jwt-payload.type';
import type { RequestWithUser } from '../utils/types/request-with-user.type';
import { MapService } from './map.service';
import { CreateSpotDto, SpotQueryDto } from './dto/spot.dto';
@ApiTags('Map')
@Controller({ path: 'map/spots', version: '1' })
export class MapController {
  constructor(private readonly service: MapService) {}
  @Get()
  @UseGuards(OptionalJwtAuthGuard)
  find(
    @Query() query: SpotQueryDto,
    @Request() req: Partial<RequestWithUser<JwtPayloadType>>,
  ) {
    return this.service.find(query, req.user ? Number(req.user.id) : undefined);
  }
  @Post()
  @ApiBearerAuth()
  @UseGuards(AuthGuard('jwt'))
  create(
    @Body() dto: CreateSpotDto,
    @Request() req: RequestWithUser<JwtPayloadType>,
  ) {
    return this.service.create(Number(req.user.id), dto);
  }
}
