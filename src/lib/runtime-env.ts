import fs from 'fs';
import path from 'path';

let _cachedReadOnly: boolean | null = null;

/**
 * Reliable runtime detection for Vercel / AWS Lambda read-only serverless environments.
 * Never depends solely on `process.env.VERCEL` (which can be disabled in project settings).
 */
export function isServerlessReadOnly(): boolean {
  if (_cachedReadOnly !== null) return _cachedReadOnly;

  if (
    process.env.VERCEL ||
    process.env.VERCEL_ENV ||
    process.env.AWS_LAMBDA_FUNCTION_NAME ||
    process.cwd().startsWith('/var/task')
  ) {
    _cachedReadOnly = true;
    return true;
  }

  try {
    fs.accessSync(path.join(process.cwd(), 'public'), fs.constants.W_OK);
    _cachedReadOnly = false;
  } catch {
    _cachedReadOnly = true;
  }
  return _cachedReadOnly;
}
