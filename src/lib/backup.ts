import crypto from 'node:crypto';

export interface EncryptedBackupEnvelope {
  version: 1;
  algorithm: 'RSA-OAEP-SHA256+AES-256-GCM';
  wrappedKeyB64: string;
  ivB64: string;
  authTagB64: string;
  ciphertextB64: string;
  ciphertextSha256: string;
}

export interface BackupManifestPayload {
  backupId: string;
  createdAt: string;
  pgVersion: string;
  algorithm: 'RSA-OAEP-SHA256+AES-256-GCM';
  ciphertextSha256: string;
  rowCounts: Record<string, number>;
}

export interface SignedBackupManifest {
  payload: BackupManifestPayload;
  signatureB64: string;
}

export function generateAsymmetricBackupKeyPair(): {
  publicKeyPem: string;
  privateKeyPem: string;
} {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  return { publicKeyPem: publicKey, privateKeyPem: privateKey };
}

export function generateManifestSigningKeyPair(): {
  publicKeyPem: string;
  privateKeyPem: string;
} {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  return { publicKeyPem: publicKey, privateKeyPem: privateKey };
}

/**
 * Asymmetric hybrid encryption:
 * The nightly backup process ONLY receives the RSA public key (`publicKeyPem`).
 * It generates a one-time AES-256-GCM key, encrypts the backup payload, wraps
 * the AES key with RSA-OAEP-SHA256, and zeroes the AES key buffer.
 * Therefore the backup worker cannot decrypt its own uploaded backups.
 */
export function encryptBackupWithPublicKey(
  plaintext: Buffer | string,
  publicKeyPem: string,
): EncryptedBackupEnvelope {
  const inputBuffer = Buffer.isBuffer(plaintext) ? plaintext : Buffer.from(plaintext, 'utf8');
  const dek = crypto.randomBytes(32);
  const iv = crypto.randomBytes(12);

  try {
    const cipher = crypto.createCipheriv('aes-256-gcm', dek, iv);
    const ciphertext = Buffer.concat([cipher.update(inputBuffer), cipher.final()]);
    const authTag = cipher.getAuthTag();

    const wrappedKey = crypto.publicEncrypt(
      {
        key: publicKeyPem,
        padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
        oaepHash: 'sha256',
      },
      dek,
    );

    const ciphertextSha256 = crypto.createHash('sha256').update(ciphertext).digest('hex');

    return {
      version: 1,
      algorithm: 'RSA-OAEP-SHA256+AES-256-GCM',
      wrappedKeyB64: wrappedKey.toString('base64'),
      ivB64: iv.toString('base64'),
      authTagB64: authTag.toString('base64'),
      ciphertextB64: ciphertext.toString('base64'),
      ciphertextSha256,
    };
  } finally {
    dek.fill(0);
  }
}

/**
 * Decryption is restricted to isolated restore/staging environments holding the RSA private key.
 */
export function decryptBackupWithPrivateKey(
  envelope: EncryptedBackupEnvelope,
  privateKeyPem: string,
): Buffer {
  const ciphertext = Buffer.from(envelope.ciphertextB64, 'base64');
  const actualSha = crypto.createHash('sha256').update(ciphertext).digest('hex');
  if (actualSha !== envelope.ciphertextSha256) {
    throw new Error('Backup ciphertext integrity check failed: SHA-256 mismatch.');
  }

  const dek = crypto.privateDecrypt(
    {
      key: privateKeyPem,
      padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
      oaepHash: 'sha256',
    },
    Buffer.from(envelope.wrappedKeyB64, 'base64'),
  );

  try {
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      dek,
      Buffer.from(envelope.ivB64, 'base64'),
    );
    decipher.setAuthTag(Buffer.from(envelope.authTagB64, 'base64'));
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } finally {
    dek.fill(0);
  }
}

export function createSignedManifest(
  payload: BackupManifestPayload,
  signingPrivateKeyPem: string,
): SignedBackupManifest {
  const canonicalPayload = JSON.stringify(payload);
  const signature = crypto.sign(null, Buffer.from(canonicalPayload, 'utf8'), signingPrivateKeyPem);
  return {
    payload,
    signatureB64: signature.toString('base64'),
  };
}

export function verifySignedManifest(
  manifest: SignedBackupManifest,
  signingPublicKeyPem: string,
): boolean {
  try {
    const canonicalPayload = JSON.stringify(manifest.payload);
    return crypto.verify(
      null,
      Buffer.from(canonicalPayload, 'utf8'),
      signingPublicKeyPem,
      Buffer.from(manifest.signatureB64, 'base64'),
    );
  } catch {
    return false;
  }
}

/**
 * Selects the newest backup whose manifest signature is valid AND whose
 * ciphertext digest matches the manifest. Forged "newest" backups fail fast.
 */
export function selectVerifiedLatestManifest(
  candidates: Array<{ manifest: SignedBackupManifest; envelope: EncryptedBackupEnvelope }>,
  signingPublicKeyPem: string,
): { manifest: SignedBackupManifest; envelope: EncryptedBackupEnvelope } {
  const sorted = [...candidates].sort((a, b) =>
    b.manifest.payload.createdAt.localeCompare(a.manifest.payload.createdAt),
  );

  for (const item of sorted) {
    const sigOk = verifySignedManifest(item.manifest, signingPublicKeyPem);
    if (!sigOk) {
      throw new Error(
        `Forged or tampered manifest detected for backup ${item.manifest.payload.backupId}.`,
      );
    }
    const rawCiphertext = Buffer.from(item.envelope.ciphertextB64, 'base64');
    const actualSha = crypto.createHash('sha256').update(rawCiphertext).digest('hex');
    if (actualSha !== item.manifest.payload.ciphertextSha256) {
      throw new Error(
        `Ciphertext tampering detected for backup ${item.manifest.payload.backupId}.`,
      );
    }
    return item;
  }

  throw new Error('No verified backup manifests found.');
}
