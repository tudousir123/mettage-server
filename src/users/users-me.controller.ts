import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Request,
  SerializeOptions,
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
import type { RequestWithUser } from '../utils/types/request-with-user.type';
import { UserMeResponseDto } from './dto/user-me-response.dto';
import { UserDataExportDto } from './dto/user-data-export.dto';
import { UsersService } from './users.service';

@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'))
@ApiTags('Users')
@Controller({
  path: 'users',
  version: '1',
})
export class UsersMeController {
  constructor(private readonly usersService: UsersService) {}

  @SerializeOptions({ groups: ['me'] })
  @Get('me')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get current human account profile and owned pets' })
  @ApiOkResponse({ type: UserMeResponseDto })
  getMe(@Request() request: RequestWithUser<JwtPayloadType>) {
    return this.usersService.getProfileWithPets(request.user.id);
  }

  @Get('me/export')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Export current user personal data archive (GDPR Article 20 portability)',
  })
  @ApiOkResponse({ type: UserDataExportDto })
  exportMyData(@Request() request: RequestWithUser<JwtPayloadType>) {
    return this.usersService.exportMyData(request.user.id);
  }

  @Delete('me')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Delete current user account (GDPR & App Store compliance)',
  })
  deleteMe(@Request() request: RequestWithUser<JwtPayloadType>): Promise<void> {
    return this.usersService.softDeleteAccount(request.user.id);
  }
}
