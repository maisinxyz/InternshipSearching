// Keeps the SQLite database in an encrypted GitHub release file, so the scheduled GitHub Actions run and your laptop
// share one copy. The repo is public: the file is gzip + AES-256-GCM, keyed by DB_KEY (GitHub secret + .env.local).
//
// Usage: npm run db:pull                 download the latest data over the local database (old one backed up first)
//        npm run db:push                 upload the local database, replacing the one GitHub Actions uses
//        node ... scripts/db-sync.ts restore | save     (used by the workflow; restore is a no-op on the very first run)
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { gunzipSync, gzipSync } from 'node:zlib';

const TAG = 'db-snapshot', ASSET = 'intern-external.sqlite.gz.enc', MAGIC = Buffer.from('IEDB1');
const DB = process.env.DATABASE_PATH || '.data/intern-external.sqlite';
const key = (salt: Buffer) => {
  const secret = process.env.DB_KEY;
  if (!secret || secret.length < 20) throw new Error('Set DB_KEY (at least 20 characters) in .env.local / the GitHub secret');
  return scryptSync(secret, salt, 32, { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
};

export function encrypt(plain: Buffer): Buffer {
  const salt = randomBytes(16), iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key(salt), iv);
  const body = Buffer.concat([c.update(gzipSync(plain, { level: 9 })), c.final()]);
  return Buffer.concat([MAGIC, salt, iv, c.getAuthTag(), body]);
}

export function decrypt(file: Buffer): Buffer {
  if (!file.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error('Not a database snapshot made by db-sync');
  let o = MAGIC.length;
  const salt = file.subarray(o, (o += 16)), iv = file.subarray(o, (o += 12)), tag = file.subarray(o, (o += 16));
  const d = createDecipheriv('aes-256-gcm', key(salt), iv);
  d.setAuthTag(tag);
  try {
    return gunzipSync(Buffer.concat([d.update(file.subarray(o)), d.final()]));
  } catch {
    throw new Error('Could not decrypt the snapshot: DB_KEY is different from the one it was saved with');
  }
}

/** A consistent single-file copy (WAL folded in), safe to take while the app has the database open. */
function snapshot(): Buffer {
  if (!existsSync(DB)) throw new Error(`No database at ${DB}`);
  const out = join(tmpdir(), `ie-snapshot-${process.pid}.sqlite`);
  rmSync(out, { force: true });
  const conn = new DatabaseSync(DB, { readOnly: true });
  conn.exec(`VACUUM INTO '${out.replace(/'/g, "''")}'`);
  conn.close();
  const data = readFileSync(out);
  rmSync(out, { force: true });
  return data;
}

const gh = (...args: string[]) => execFileSync('gh', args, { stdio: ['ignore', 'pipe', 'pipe'] }).toString();
const stderr = (e: unknown) => String((e as { stderr?: Buffer }).stderr ?? e);
/** Only a definite "not found" means there's no snapshot; any other failure (network, auth) stops everything. */
const releaseExists = () => {
  try { gh('release', 'view', TAG, '--json', 'tagName'); return true; } catch (e) {
    if (/release not found|not found/i.test(stderr(e))) return false;
    throw new Error(`Couldn't check the snapshot release: ${stderr(e).trim()}`);
  }
};

function download(): Buffer | null {
  if (!releaseExists()) return null;
  const dir = join(tmpdir(), `ie-dl-${process.pid}`);
  rmSync(dir, { recursive: true, force: true });
  try {
    gh('release', 'download', TAG, '--pattern', ASSET, '--dir', dir);
  } catch (e) {
    if (/no assets match/i.test(stderr(e))) return null;
    throw e;
  }
  const data = readFileSync(join(dir, ASSET));
  rmSync(dir, { recursive: true, force: true });
  return data;
}

function upload(data: Buffer) {
  if (!releaseExists()) {
    gh('release', 'create', TAG, '--title', 'Database snapshot (encrypted)', '--latest=false', '--prerelease',
      '--notes', 'Encrypted SQLite snapshot written by the scheduled collector. Not a software release. Decrypt with `npm run db:pull` and DB_KEY.');
  }
  const file = join(tmpdir(), ASSET);
  writeFileSync(file, data);
  gh('release', 'upload', TAG, file, '--clobber');
  rmSync(file, { force: true });
}

function install(plain: Buffer, backup: boolean) {
  mkdirSync(dirname(DB), { recursive: true });
  if (backup && existsSync(DB)) {
    const b = `${DB.replace(/\.sqlite$/, '')}-backup-${new Date().toISOString().replace(/[:.]/g, '-')}.sqlite`;
    copyFileSync(DB, b);
    console.log(`backed up the local database to ${b}`);
  }
  const tmp = `${DB}.incoming`;
  writeFileSync(tmp, plain);
  for (const ext of ['-wal', '-shm']) rmSync(DB + ext, { force: true });
  renameSync(tmp, DB);
}

const cmd = process.argv[2];
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  if (cmd === 'pull' || cmd === 'restore') {
    const data = download();
    // Never start a scheduled run from an empty database: its save would replace the real data.
    if (!data && cmd === 'restore') throw new Error(`No snapshot in release "${TAG}" yet. Run \`npm run db:push\` once from your laptop.`);
    if (!data) console.log(`no snapshot on GitHub yet (release "${TAG}")`);
    else { install(decrypt(data), cmd === 'pull'); console.log(`restored ${DB} from GitHub (${(data.length / 1e6).toFixed(1)} MB encrypted)`); }
  } else if (cmd === 'push' || cmd === 'save') {
    const data = encrypt(snapshot());
    upload(data);
    console.log(`saved ${DB} to GitHub release "${TAG}" (${(data.length / 1e6).toFixed(1)} MB encrypted)`);
  } else {
    console.error('usage: db-sync.ts pull | push | restore | save');
    process.exit(1);
  }
}
