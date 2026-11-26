import { Controller, Get } from '@nestjs/common';
import { CurrentSession, type Session } from '../auth/session';

@Controller('me')
export class MeController {
  @Get()
  get(@CurrentSession() session: Session) {
    return { userId: session.userId, mfa: session.mfa };
  }
}
