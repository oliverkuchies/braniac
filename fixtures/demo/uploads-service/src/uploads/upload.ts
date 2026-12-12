import { withRetry } from './retry';
import type { Upload } from './types';

export async function uploadDocument(upload: Upload, body: Blob): Promise<void> {
  await withRetry(async () => {
    const response = await fetch(`/api/uploads/${upload.id}`, { method: 'PUT', body });
    if (!response.ok) {
      throw Object.assign(new Error(`Upload failed with ${response.status}`), { status: response.status });
    }
  });
}
