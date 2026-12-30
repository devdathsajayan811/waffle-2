import path from 'path';
import { tursoUrl } from './security.js';
import { cancelRestore, createBackup, listBackups, stageRestore } from './backup.js';
import { backupDir } from './paths.js';

const [command, which] = process.argv.slice(2);

function printBackups() {
  const backups = listBackups();
  if (backups.length === 0) return console.log(`No backups in ${backupDir} yet.`);
  console.log(`Backups in ${backupDir}, newest first:`);
  for (const b of backups) console.log(`  ${b.name}   ${new Date(b.createdAt).toLocaleString()}   ${Math.ceil(b.size / 1024)} KB`);
}

try {
  if (tursoUrl) {
    throw new Error('The shop\'s data is online, in Turso, which keeps its own backups. See "Backups" in README.md.');
  } else if (command === 'backup') {
    console.log(`Backup saved: ${path.join(backupDir, (await createBackup()).name)}`);
  } else if (!which) {
    printBackups();
    console.log('\nTo restore one: npm run restore -- latest   (or a name from the list)');
  } else if (which === 'cancel') {
    console.log(cancelRestore() ? 'The waiting restore was cancelled.' : 'No restore was waiting.');
  } else {
    console.log(`Checked and ready: ${await stageRestore(which)}`);
    console.log('Restart the server to finish. Changes made since that backup will be replaced; a copy of the current data is kept.');
    console.log('Changed your mind? npm run restore -- cancel');
  }
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
}
