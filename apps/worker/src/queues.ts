/** Queue names shared by the API (producer) and worker (consumer). */
export const QUEUES = {
  /** Sprint 3: sharp thumbnails/web copies, HEIC, EXIF/GPS strip, magic-byte check */
  imageProcess: 'image-process',
  /** Sprint 5: split ZIP builds for album/event downloads */
  zipBuild: 'zip-build',
  /** Sprint 5: daily lifecycle transitions + 30-day trash purge */
  lifecycle: 'lifecycle',
} as const;

export interface ImageProcessJob {
  photoId: string;
  workspaceId: string;
  eventId: string;
  objectKey: string;
}
