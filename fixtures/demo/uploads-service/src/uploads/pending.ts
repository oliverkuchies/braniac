import type { Upload } from './types';

export function pendingUploads(queued: Upload[], completed: Upload[]): Upload[] {
  const done = new Set(completed.map((upload) => upload.checksum));
  return queued.filter((upload) => !done.has(upload.checksum));
}
