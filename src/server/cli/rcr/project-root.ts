import { dirname, resolve } from 'path';

// A standalone executable's import.meta.dir is inside Bun's virtual filesystem.
// Keep build/rcr in the checkout so .env and db-manager.sh share one root.
export const projectRoot = Bun.isStandaloneExecutable
  ? resolve(dirname(process.execPath), '..')
  : resolve(import.meta.dir, '../../../..');
