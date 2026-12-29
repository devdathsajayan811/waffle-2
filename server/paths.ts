import 'dotenv/config';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** On a live server this must be on a permanent disk: set WAFFLE_DB_PATH. */
export const dbPath = path.resolve(process.env.WAFFLE_DB_PATH || path.join(root, 'waffle_wisk.db'));
export const backupDir = path.resolve(process.env.WAFFLE_BACKUP_DIR || path.join(path.dirname(dbPath), 'backups'));
/** A backup waiting to replace the database at the next start. */
export const pendingRestorePath = `${dbPath}.restore`;
export const uploadsDir = path.join(root, 'uploads');
export const distDir = path.join(root, 'dist');
