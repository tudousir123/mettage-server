import { Body, Controller, Post, Request, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiCreatedResponse, ApiTags } from '@nestjs/swagger';
import { JwtPayloadType } from '../auth/strategies/types/jwt-payload.type';
import { RequestWithUser } from '../utils/types/request-with-user.type';
import { CreateSpeciesRequestDto } from './dto/create-species-request.dto';
import { SpeciesRequestsService } from './species-requests.service';

@ApiTags('Species requests')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'))
@Controller({ path: 'species-requests', version: '1' })
export class SpeciesRequestsController {
  constructor(
    private readonly speciesRequestsService: SpeciesRequestsService,
  ) {}

  @Post()
  @ApiCreatedResponse({ description: 'Species request queued for review' })
  create(
    @Request() req: RequestWithUser<JwtPayloadType>,
    @Body() dto: CreateSpeciesRequestDto,
  ) {
    return this.speciesRequestsService.create(Number(req.user.id), dto);
  }
}
