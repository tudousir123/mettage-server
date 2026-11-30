import { Controller, Get, Version } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

import { HomeService } from './home.service';

@ApiTags('Home')
@Controller()
export class HomeController {
  constructor(private readonly service: HomeService) {}

  @Get()
  appInfo() {
    return this.service.appInfo();
  }

  @Get('health')
  @Version('1')
  @ApiOperation({ summary: 'Health check for API, PostgreSQL, and Redis' })
  health() {
    return this.service.healthCheck();
  }
}
