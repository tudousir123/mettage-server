import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtPayloadType } from '../auth/strategies/types/jwt-payload.type';
import { OptionalJwtAuthGuard } from '../common/guards/optional-jwt-auth.guard';
import { RequestWithUser } from '../utils/types/request-with-user.type';
import { CreateWalkDto, WalkQueryDto } from './dto/walk.dto';
import { WalksService } from './walks.service';

@ApiTags('Walks')
@ApiBearerAuth()
@Controller({ path: 'walks', version: '1' })
export class WalksController {
  constructor(private readonly walks: WalksService) {}
  @Post()
  @UseGuards(AuthGuard('jwt'))
  create(
    @Request() req: RequestWithUser<JwtPayloadType>,
    @Body() dto: CreateWalkDto,
  ) {
    return this.walks.create(Number(req.user.id), dto);
  }
  @Get()
  @UseGuards(AuthGuard('jwt'))
  findMine(
    @Request() req: RequestWithUser<JwtPayloadType>,
    @Query() query: WalkQueryDto,
  ) {
    return this.walks.findMine(Number(req.user.id), query);
  }
  @Get(':id')
  @UseGuards(OptionalJwtAuthGuard)
  @ApiOperation({
    summary: 'Author gets full trace; others get only the safe public trace',
  })
  findDetail(
    @Param('id', ParseUUIDPipe) id: string,
    @Request() req: Partial<RequestWithUser<JwtPayloadType>>,
  ) {
    return this.walks.findDetail(
      id,
      req.user ? Number(req.user.id) : undefined,
    );
  }
  @Delete(':id')
  @UseGuards(AuthGuard('jwt'))
  @HttpCode(204)
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Request() req: RequestWithUser<JwtPayloadType>,
  ) {
    return this.walks.remove(id, Number(req.user.id));
  }
}
