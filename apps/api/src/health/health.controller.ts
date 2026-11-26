import { Controller, Get } from '@nestjs/common';
import { APP_NAME } from '@snap5/shared';
import { Public } from '../auth/session';

@Controller('health')
export class HealthController {
  @Public()
  @Get()
  get() {
    return { ok: true, service: `${APP_NAME.toLowerCase()}-api` };
  }
}
