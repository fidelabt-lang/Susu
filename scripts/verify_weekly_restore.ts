import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { Pool } from 'pg';
import {
  decryptBackupWithPrivateKey,
  selectVerifiedLatestManifest,
  type EncryptedBackupEnvelope,
  type SignedBackupManifest,
} from '../src/lib/backup.ts';

async function verifyWeeklyRestore() {
  const backupDir = path.resolve(process.env['BACKUP_DIR'] || './backups');
  const signingPublicKey = process.env['MANIFEST_SIGNING_PUBLIC_KEY']?.trim();
  const backupPrivateKey = process.env['BACKUP_PRIVATE_KEY_PEM']?.trim();

  if (!signingPublicKey || !backupPrivateKey) {
    throw new Error('MANIFEST_SIGNING_PUBLIC_KEY and BACKUP_PRIVATE_KEY_PEM are required.');
  }

  const files = fs.readdirSync(backupDir).filter((f) => f.endsWith('.manifest.json'));
  const candidates = files.map((file) => {
    const manifest = JSON.parse(
      fs.readFileSync(path.join(backupDir, file), 'utf8'),
    ) as SignedBackupManifest;
    const encFile = file.replace('.manifest.json', '.enc.json');
    const envelope = JSON.parse(
      fs.readFileSync(path.join(backupDir, encFile), 'utf8'),
    ) as EncryptedBackupEnvelope;
    return { manifest, envelope };
  });

  // Fails immediately if the newest manifest is forged or ciphertext is tampered
  const latest = selectVerifiedLatestManifest(candidates, signingPublicKey);
  const plaintext = decryptBackupWithPrivateKey(latest.envelope, backupPrivateKey).toString('utf8');

  const scratchDb = `scratch_restore_${Date.now()}`;
  const pgHost = process.env['SQL_HOST'];
  const pgUser = process.env['SQL_ADMIN_USER'] || process.env['SQL_USER'];
  const pgPassword = process.env['SQL_ADMIN_PASSWORD'] || process.env['SQL_PASSWORD'];
  const adminDb = process.env['SQL_DB_NAME'] || 'postgres';

  if (pgHost && pgUser && pgPassword && plaintext.trimStart().startsWith('--')) {
    const adminPool = new Pool({
      host: pgHost,
      user: pgUser,
      password: pgPassword,
      database: adminDb,
    });
    try {
      await adminPool.query(`CREATE DATABASE "${scratchDb}";`);
      const scratchPool = new Pool({
        host: pgHost,
        user: pgUser,
        password: pgPassword,
        database: scratchDb,
      });
      try {
        await scratchPool.query(plaintext);
        const countRes = await scratchPool.query(
          "SELECT count(*)::int AS tables FROM pg_tables WHERE schemaname = 'public';",
        );
        console.log(
          `Weekly scratch restore verified ${countRes.rows[0].tables} tables in ${scratchDb}`,
        );
      } finally {
        await scratchPool.end();
        await adminPool.query(`DROP DATABASE IF EXISTS "${scratchDb}";`);
      }
    } finally {
      await adminPool.end();
    }
  } else {
    const parsed = JSON.parse(plaintext) as { snapshot: Record<string, unknown[]> };
    console.log(
      `Weekly logical restore verified ${Object.keys(parsed.snapshot).length} tables from ${latest.manifest.payload.backupId}`,
    );
  }
}

verifyWeeklyRestore().catch((err) => {
  console.error('Weekly restore check failed:', err);
  process.exit(1);
});
