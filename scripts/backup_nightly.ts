import 'dotenv/config';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { Pool } from 'pg';
import {
  createSignedManifest,
  encryptBackupWithPublicKey,
  generateAsymmetricBackupKeyPair,
  generateManifestSigningKeyPair,
} from '../src/lib/backup.ts';

async function runNightlyBackup() {
  const backupDir = path.resolve(process.env['BACKUP_DIR'] || './backups');
  fs.mkdirSync(backupDir, { recursive: true });

  const backupPublicKeyPem = process.env['BACKUP_PUBLIC_KEY_PEM']?.trim();
  const manifestSigningPrivateKey = process.env['MANIFEST_SIGNING_PRIVATE_KEY']?.trim();

  if (!backupPublicKeyPem || !manifestSigningPrivateKey) {
    throw new Error(
      'BACKUP_PUBLIC_KEY_PEM and MANIFEST_SIGNING_PRIVATE_KEY must be set in environment variables.',
    );
  }

  const backupId = `nightly-${new Date().toISOString().replace(/[:.]/g, '-')}`;
  const pgHost = process.env['SQL_HOST'];
  const pgUser = process.env['SQL_USER'];
  const pgPassword = process.env['SQL_PASSWORD'];
  const pgDb = process.env['SQL_DB_NAME'];

  if (!pgHost || !pgUser || !pgPassword || !pgDb) {
    throw new Error('SQL_HOST, SQL_USER, SQL_PASSWORD, and SQL_DB_NAME are required.');
  }

  let dumpSql: string;
  let pgVersion = 'PostgreSQL (logical)';
  const rowCounts: Record<string, number> = {};

  const pool = new Pool({
    host: pgHost,
    user: pgUser,
    password: pgPassword,
    database: pgDb,
  });

  try {
    const verRes = await pool.query('SHOW server_version;');
    pgVersion = `PostgreSQL ${verRes.rows[0]?.server_version ?? 'unknown'}`;

    const tablesRes = await pool.query(
      "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename;",
    );
    const snapshot: Record<string, unknown[]> = {};
    for (const row of tablesRes.rows) {
      const t = String(row.tablename);
      const dataRes = await pool.query(`SELECT * FROM "${t.replace(/"/g, '')}";`);
      snapshot[t] = dataRes.rows;
      rowCounts[t] = dataRes.rows.length;
    }

    try {
      dumpSql = execFileSync(
        'pg_dump',
        ['-h', pgHost, '-U', pgUser, '-d', pgDb, '--no-owner', '--no-privileges'],
        { env: { ...process.env, PGPASSWORD: pgPassword }, encoding: 'utf8' },
      );
    } catch {
      dumpSql = JSON.stringify({ pgVersion, exportedAt: new Date().toISOString(), snapshot });
    }
  } finally {
    await pool.end();
  }

  // Backup worker ONLY uses public key — it cannot decrypt this output!
  const envelope = encryptBackupWithPublicKey(dumpSql, backupPublicKeyPem);
  const manifest = createSignedManifest(
    {
      backupId,
      createdAt: new Date().toISOString(),
      pgVersion,
      algorithm: envelope.algorithm,
      ciphertextSha256: envelope.ciphertextSha256,
      rowCounts,
    },
    manifestSigningPrivateKey,
  );

  fs.writeFileSync(path.join(backupDir, `${backupId}.enc.json`), JSON.stringify(envelope, null, 2));
  fs.writeFileSync(
    path.join(backupDir, `${backupId}.manifest.json`),
    JSON.stringify(manifest, null, 2),
  );

  console.log(`Encrypted nightly backup ${backupId} written to ${backupDir}`);
}

if (process.argv[1]?.endsWith('backup_nightly.ts')) {
  runNightlyBackup().catch((err) => {
    console.error('Nightly backup failed:', err);
    process.exit(1);
  });
}

export { generateAsymmetricBackupKeyPair, generateManifestSigningKeyPair };
