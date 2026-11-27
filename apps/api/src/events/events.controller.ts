import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  completeUploadSchema,
  createAlbumSchema,
  createClientSchema,
  createEventSchema,
  createUploadSchema,
  idListSchema,
  updateAlbumSchema,
  updateClientSchema,
  updateEventSchema,
  type CompleteUploadInput,
  type CreateClientInput,
  type CreateEventInput,
  type CreateUploadInput,
  type UpdateEventInput,
} from '@snap5/shared';
import { z } from 'zod';
import { CurrentSession, RequireRecentAuth, type Session } from '../auth/session';
import { ClientsService } from '../clients/clients.service';
import { ZodPipe } from '../common/zod.pipe';
import { PhotosService } from '../uploads/photos.service';
import { EventsService } from './events.service';

/** Restore and delete-forever both target one kind of trashed item. */
const restoreSchema = z
  .object({ kind: z.enum(['event', 'album', 'photo']), ids: idListSchema.shape.ids })
  .strict();

/** Thin HTTP layer; every rule lives in the services and the database. */
@Controller()
export class EventsController {
  constructor(
    private readonly events: EventsService,
    private readonly clients: ClientsService,
    private readonly photos: PhotosService,
  ) {}

  // ---- clients
  @Get('workspaces/:ws/clients')
  listClients(@CurrentSession() s: Session, @Param('ws') ws: string) {
    return this.clients.list(s.userId, ws);
  }
  @Post('workspaces/:ws/clients')
  createClient(
    @CurrentSession() s: Session,
    @Param('ws') ws: string,
    @Body(new ZodPipe(createClientSchema)) b: CreateClientInput,
  ) {
    return this.clients.create(s.userId, ws, b);
  }
  @Patch('workspaces/:ws/clients/:id')
  updateClient(
    @CurrentSession() s: Session,
    @Param('ws') ws: string,
    @Param('id') id: string,
    @Body(new ZodPipe(updateClientSchema)) b: Partial<CreateClientInput>,
  ) {
    return this.clients.update(s.userId, ws, id, b);
  }
  @HttpCode(204)
  @Delete('workspaces/:ws/clients/:id')
  removeClient(@CurrentSession() s: Session, @Param('ws') ws: string, @Param('id') id: string) {
    return this.clients.remove(s.userId, ws, id);
  }

  // ---- events
  @Get('workspaces/:ws/events')
  list(@CurrentSession() s: Session, @Param('ws') ws: string) {
    return this.events.list(s.userId, ws);
  }
  @Post('workspaces/:ws/events')
  create(
    @CurrentSession() s: Session,
    @Param('ws') ws: string,
    @Body(new ZodPipe(createEventSchema)) b: CreateEventInput,
  ) {
    return this.events.create(s.userId, ws, b);
  }
  @Get('events/:eventId')
  get(@CurrentSession() s: Session, @Param('eventId') id: string) {
    return this.events.get(s.userId, id);
  }
  @Patch('events/:eventId')
  update(
    @CurrentSession() s: Session,
    @Param('eventId') id: string,
    @Body(new ZodPipe(updateEventSchema)) b: UpdateEventInput,
  ) {
    return this.events.update(s.userId, id, b);
  }
  @RequireRecentAuth()
  @HttpCode(204)
  @Delete('events/:eventId')
  remove(@CurrentSession() s: Session, @Param('eventId') id: string) {
    return this.events.remove(s.userId, id);
  }

  // ---- albums
  @Post('events/:eventId/albums')
  createAlbum(
    @CurrentSession() s: Session,
    @Param('eventId') id: string,
    @Body(new ZodPipe(createAlbumSchema)) b: { name: string },
  ) {
    return this.events.createAlbum(s.userId, id, b.name);
  }
  @Patch('albums/:albumId')
  updateAlbum(
    @CurrentSession() s: Session,
    @Param('albumId') id: string,
    @Body(new ZodPipe(updateAlbumSchema)) b: { name?: string; sortOrder?: number },
  ) {
    return this.events.updateAlbum(s.userId, id, b);
  }
  @RequireRecentAuth()
  @HttpCode(204)
  @Delete('albums/:albumId')
  removeAlbum(@CurrentSession() s: Session, @Param('albumId') id: string) {
    return this.events.removeAlbum(s.userId, id);
  }

  // ---- photos
  @Get('albums/:albumId/photos')
  listPhotos(
    @CurrentSession() s: Session,
    @Param('albumId') id: string,
    @Query('cursor') cursor?: string,
  ) {
    return this.photos.list(s.userId, id, cursor);
  }
  @Get('photos/:photoId/download')
  download(@CurrentSession() s: Session, @Param('photoId') id: string) {
    return this.photos.download(s.userId, id);
  }
  @RequireRecentAuth()
  @Post('events/:eventId/photos/delete')
  removePhotos(
    @CurrentSession() s: Session,
    @Param('eventId') id: string,
    @Body(new ZodPipe(idListSchema)) b: { ids: string[] },
  ) {
    return this.photos.remove(s.userId, id, b.ids);
  }

  // ---- uploads (direct to storage; bytes never touch the API)
  @Throttle({ default: { limit: 600, ttl: 60_000 } })
  @Post('events/:eventId/uploads')
  createUpload(
    @CurrentSession() s: Session,
    @Param('eventId') id: string,
    @Body(new ZodPipe(createUploadSchema)) b: CreateUploadInput,
  ) {
    return this.photos.createUpload(s.userId, id, b);
  }
  @Throttle({ default: { limit: 3000, ttl: 60_000 } })
  @Get('uploads/:photoId/parts/:part')
  signPart(
    @CurrentSession() s: Session,
    @Param('photoId') id: string,
    @Param('part') part: string,
    @Query('uploadId') uploadId: string,
  ) {
    return this.photos.signPart(s.userId, id, String(uploadId ?? ''), Number(part));
  }
  @Throttle({ default: { limit: 600, ttl: 60_000 } })
  @Post('uploads/:photoId/complete')
  complete(
    @CurrentSession() s: Session,
    @Param('photoId') id: string,
    @Body(new ZodPipe(completeUploadSchema)) b: CompleteUploadInput,
  ) {
    return this.photos.completeUpload(s.userId, id, b);
  }
  @HttpCode(204)
  @Delete('uploads/:photoId')
  abort(
    @CurrentSession() s: Session,
    @Param('photoId') id: string,
    @Query('uploadId') uploadId: string,
  ) {
    return this.photos.abortUpload(s.userId, id, String(uploadId ?? ''));
  }

  // ---- trash (owner)
  @Get('workspaces/:ws/trash')
  trash(@CurrentSession() s: Session, @Param('ws') ws: string) {
    return this.events.trash(s.userId, ws);
  }
  @Post('workspaces/:ws/trash/restore')
  restore(
    @CurrentSession() s: Session,
    @Param('ws') ws: string,
    @Body(new ZodPipe(restoreSchema)) b: z.infer<typeof restoreSchema>,
  ) {
    return this.events.restore(s.userId, ws, b.kind, b.ids);
  }
  /** Delete forever: owner + recent sign-in. Files are removed by the worker. */
  @RequireRecentAuth()
  @Post('workspaces/:ws/trash/purge')
  purge(
    @CurrentSession() s: Session,
    @Param('ws') ws: string,
    @Body(new ZodPipe(restoreSchema)) b: z.infer<typeof restoreSchema>,
  ) {
    return this.events.purge(s.userId, ws, b);
  }
  @RequireRecentAuth()
  @Post('workspaces/:ws/trash/empty')
  emptyTrash(@CurrentSession() s: Session, @Param('ws') ws: string) {
    return this.events.purge(s.userId, ws, 'all');
  }
}
