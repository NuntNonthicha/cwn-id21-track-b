import path from 'node:path';

/** Where uploaded invoice images are stored (absolute path is saved in items.file_path for the Dispatcher). */
export function uploadDir(): string {
  return path.resolve(process.env.UPLOAD_DIR || path.join(process.cwd(), 'data', 'uploads'));
}
