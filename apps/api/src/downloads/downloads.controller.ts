import { Body, Controller, Get, Param, Post, UnauthorizedException } from '@nestjs/common';
import { createZipSchema, STEP_UP_MAX_AGE_SECONDS } from '@snap5/shared';
import { CurrentSession, type Session } from '../auth/session';
import { ZodPipe } from '../common/zod.pipe';
import { DownloadsService } from './downloads.service';

@Controller()
export class DownloadsController {
  constructor(private readonly downloads: DownloadsService) {}

  /**
   * Whole-album/event ZIP. Originals require a recent sign-in (step-up,
   * CLAUDE.md rule 7); web-size guest downloads don't.
   */
  @Post('events/:eventId/downloads')
  async create(
    @CurrentSession() s: Session,
    @Param('eventId') id: string,
    @Body(new ZodPipe(createZipSchema)) b: { albumId?: string },
  ) {
    const quality = await this.downloads.quality(s.userId, id);
    if (quality === 'original' && Date.now() / 1000 - s.authTime > STEP_UP_MAX_AGE_SECONDS) {
      throw new UnauthorizedException({
        statusCode: 401,
        code: 'recent_auth_required',
        message: 'Please verify it’s you to continue',
        provider: s.provider,
      });
    }
    return this.downloads.create(s.userId, id, b.albumId, quality);
  }
  @Get('events/:eventId/downloads')
  list(@CurrentSession() s: Session, @Param('eventId') id: string) {
    return this.downloads.listMine(s.userId, id);
  }
  @Get('downloads/:id')
  get(@CurrentSession() s: Session, @Param('id') id: string) {
    return this.downloads.get(s.userId, id);
  }
}
