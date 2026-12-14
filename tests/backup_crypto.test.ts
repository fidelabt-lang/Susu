import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createSignedManifest,
  decryptBackupWithPrivateKey,
  encryptBackupWithPublicKey,
  generateAsymmetricBackupKeyPair,
  generateManifestSigningKeyPair,
  selectVerifiedLatestManifest,
  verifySignedManifest,
} from '../src/lib/backup.ts';

test('asymmetric backup encryption keeps backup worker blind to member data', () => {
  const backupKeys = generateAsymmetricBackupKeyPair();
  const memberSensitiveDump = JSON.stringify({
    users: [{ email: 'tigist@equb.et', amountMinor: 500000 }],
  });

  // Nightly backup worker ONLY gets publicKeyPem
  const envelope = encryptBackupWithPublicKey(memberSensitiveDump, backupKeys.publicKeyPem);
  assert.equal(envelope.algorithm, 'RSA-OAEP-SHA256+AES-256-GCM');
  assert.equal(Buffer.from(envelope.ciphertextB64, 'base64').includes('tigist@equb.et'), false);

  // Attempting to decrypt with the public key must fail
  assert.throws(() => decryptBackupWithPrivateKey(envelope, backupKeys.publicKeyPem));

  // Isolated recovery environment decrypts using privateKeyPem
  const recovered = decryptBackupWithPrivateKey(envelope, backupKeys.privateKeyPem).toString('utf8');
  assert.equal(recovered, memberSensitiveDump);
});

test('signed backup manifests detect forged newest backup and ciphertext tampering', () => {
  const backupKeys = generateAsymmetricBackupKeyPair();
  const signingKeys = generateManifestSigningKeyPair();
  const attackerSigningKeys = generateManifestSigningKeyPair();

  const legitimateEnvelope = encryptBackupWithPublicKey('pg_dump valid v1', backupKeys.publicKeyPem);
  const legitimateManifest = createSignedManifest(
    {
      backupId: 'bkp-legit-01',
      createdAt: '2026-12-13T02:00:00.000Z',
      pgVersion: 'PostgreSQL 16.4',
      algorithm: legitimateEnvelope.algorithm,
      ciphertextSha256: legitimateEnvelope.ciphertextSha256,
      rowCounts: { contributions: 42 },
    },
    signingKeys.privateKeyPem,
  );

  assert.equal(verifySignedManifest(legitimateManifest, signingKeys.publicKeyPem), true);

  // Attacker injects a newer backup signed with an unauthorized key
  const forgedEnvelope = encryptBackupWithPublicKey('pg_dump forged', backupKeys.publicKeyPem);
  const forgedManifest = createSignedManifest(
    {
      backupId: 'bkp-forged-99',
      createdAt: '2026-12-14T03:00:00.000Z',
      pgVersion: 'PostgreSQL 16.4',
      algorithm: forgedEnvelope.algorithm,
      ciphertextSha256: forgedEnvelope.ciphertextSha256,
      rowCounts: { contributions: 0 },
    },
    attackerSigningKeys.privateKeyPem,
  );

  assert.throws(
    () =>
      selectVerifiedLatestManifest(
        [
          { manifest: legitimateManifest, envelope: legitimateEnvelope },
          { manifest: forgedManifest, envelope: forgedEnvelope },
        ],
        signingKeys.publicKeyPem,
      ),
    /Forged or tampered manifest detected/,
  );

  // Selecting only valid manifest succeeds
  const selected = selectVerifiedLatestManifest(
    [{ manifest: legitimateManifest, envelope: legitimateEnvelope }],
    signingKeys.publicKeyPem,
  );
  assert.equal(selected.manifest.payload.backupId, 'bkp-legit-01');
});
