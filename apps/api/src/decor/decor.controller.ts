import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import {
  completeUploadSchema,
  createDecorUploadSchema,
  idListSchema,
  updateThemeSchema,
  type CompleteUploadInput,
  type CreateDecorUploadInput,
  type UpdateThemeInput,
} from '@snap5/shared';
import { CurrentSession, type Session } from '../auth/session';
import { ZodPipe } from '../common/zod.pipe';
import { DecorService } from './decor.service';

@Controller()
export class DecorController {
  constructor(private readonly decor: DecorService) {}

  @Get('events/:eventId/theme')
  get(
    @CurrentSession() s: Session,
    @Param('eventId') id: string,
    @Query('albumId') albumId?: string,
  ) {
    return this.decor.get(s.userId, id, albumId || null);
  }
  @Put('events/:eventId/theme')
  update(
    @CurrentSession() s: Session,
    @Param('eventId') id: string,
    @Body(new ZodPipe(updateThemeSchema)) b: UpdateThemeInput,
  ) {
    return this.decor.update(s.userId, id, b);
  }
  @HttpCode(204)
  @Delete('events/:eventId/albums/:albumId/theme')
  removeAlbumTheme(
    @CurrentSession() s: Session,
    @Param('eventId') id: string,
    @Param('albumId') albumId: string,
  ) {
    return this.decor.removeAlbumTheme(s.userId, id, albumId);
  }

  @Post('events/:eventId/decor/uploads')
  createUpload(
    @CurrentSession() s: Session,
    @Param('eventId') id: string,
    @Body(new ZodPipe(createDecorUploadSchema)) b: CreateDecorUploadInput,
  ) {
    return this.decor.createUpload(s.userId, id, b);
  }
  @Get('decor-uploads/:mediaId/parts/:part')
  signPart(
    @CurrentSession() s: Session,
    @Param('mediaId') id: string,
    @Param('part') part: string,
    @Query('uploadId') uploadId: string,
  ) {
    return this.decor.signPart(s.userId, id, String(uploadId ?? ''), Number(part));
  }
  @Post('decor-uploads/:mediaId/complete')
  complete(
    @CurrentSession() s: Session,
    @Param('mediaId') id: string,
    @Body(new ZodPipe(completeUploadSchema)) b: CompleteUploadInput,
  ) {
    return this.decor.complete(s.userId, id, b);
  }
  @HttpCode(204)
  @Delete('decor-uploads/:mediaId')
  abort(
    @CurrentSession() s: Session,
    @Param('mediaId') id: string,
    @Query('uploadId') uploadId: string,
  ) {
    return this.decor.abort(s.userId, id, String(uploadId ?? ''));
  }

  @HttpCode(204)
  @Post('decor/:mediaId/reorder')
  reorder(
    @CurrentSession() s: Session,
    @Param('mediaId') id: string,
    @Body(new ZodPipe(idListSchema)) b: { ids: string[] },
  ) {
    return this.decor.reorder(s.userId, id, b.ids);
  }
  @HttpCode(204)
  @Delete('decor/:mediaId')
  remove(@CurrentSession() s: Session, @Param('mediaId') id: string) {
    return this.decor.remove(s.userId, id);
  }
}
