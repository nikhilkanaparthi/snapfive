/** Queue names shared by the API (producer) and worker (consumer). */
export const QUEUES = {
  imageProcess: 'image-process',
  decorProcess: 'decor-process',
  zipBuild: 'zip-build',
  lifecycle: 'lifecycle',
  trashPurge: 'trash-purge',
  notify: 'notify',
} as const;
