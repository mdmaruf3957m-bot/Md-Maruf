import crypto from 'node:crypto';
import { db, getSetting, setSetting, addLog } from './db.ts';
import type { StoredCredential } from '../shared/types.ts';

interface SecretPayload {
  username: string;
  user_id: string;
  password: string;
}

// Derived AES-256-GCM key held strictly in server RAM while vault is unlocked
let unlockedEncryptionKey: Buffer | null = null;

function hashPassword(password: string, saltHex: string): Buffer {
  return crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), 64);
}

function deriveEncryptionKey(password: string, encSaltHex: string): Buffer {
  return crypto.scryptSync(password, Buffer.from(encSaltHex, 'hex'), 32);
}

export function getVaultStatus(): { hasMasterPassword: boolean; unlocked: boolean } {
  const hash = getSetting('master_password_hash');
  return {
    hasMasterPassword: Boolean(hash),
    unlocked: Boolean(unlockedEncryptionKey),
  };
}

export function setupMasterPassword(password: string): void {
  if (!password || password.length < 6) {
    throw new Error('Master password must be at least 6 characters.');
  }
  const existing = getSetting('master_password_hash');
  if (existing) {
    throw new Error('Master password is already configured. Use unlock or change-password instead.');
  }
  const authSalt = crypto.randomBytes(16).toString('hex');
  const encSalt = crypto.randomBytes(16).toString('hex');
  const hash = hashPassword(password, authSalt).toString('hex');

  setSetting('master_password_salt', authSalt);
  setSetting('master_password_enc_salt', encSalt);
  setSetting('master_password_hash', hash);

  unlockedEncryptionKey = deriveEncryptionKey(password, encSalt);
  addLog('security', 'vault', 'Master Password configured and AES-256-GCM credential vault unlocked.');
}

export function unlockVault(password: string): boolean {
  const storedHashHex = getSetting('master_password_hash');
  const authSalt = getSetting('master_password_salt');
  const encSalt = getSetting('master_password_enc_salt');
  if (!storedHashHex || !authSalt || !encSalt) {
    throw new Error('Master password has not been set up yet.');
  }
  const candidate = hashPassword(password, authSalt);
  const stored = Buffer.from(storedHashHex, 'hex');
  if (candidate.length !== stored.length || !crypto.timingSafeEqual(candidate, stored)) {
    addLog('warn', 'vault', 'Failed master password unlock attempt.');
    return false;
  }
  unlockedEncryptionKey = deriveEncryptionKey(password, encSalt);
  addLog('security', 'vault', 'Credential vault unlocked.');
  return true;
}

export function lockVault(): void {
  if (unlockedEncryptionKey) {
    unlockedEncryptionKey.fill(0);
    unlockedEncryptionKey = null;
  }
  addLog('security', 'vault', 'Credential vault locked.');
}

export function changeMasterPassword(currentPassword: string, newPassword: string): void {
  if (!newPassword || newPassword.length < 6) {
    throw new Error('New master password must be at least 6 characters.');
  }
  if (!unlockVault(currentPassword)) {
    throw new Error('Current master password is incorrect.');
  }

  const rows = db.prepare('SELECT id, encrypted_payload FROM credentials').all() as Array<{
    id: string;
    encrypted_payload: string;
  }>;

  const decryptedList = rows.map((row) => ({
    id: row.id,
    payload: decryptPayloadWithKey(row.encrypted_payload, unlockedEncryptionKey!),
  }));

  const newAuthSalt = crypto.randomBytes(16).toString('hex');
  const newEncSalt = crypto.randomBytes(16).toString('hex');
  const newHash = hashPassword(newPassword, newAuthSalt).toString('hex');
  const newKey = deriveEncryptionKey(newPassword, newEncSalt);

  db.exec('BEGIN');
  try {
    const updateStmt = db.prepare('UPDATE credentials SET encrypted_payload = ?, updated_at = ? WHERE id = ?');
    const now = new Date().toISOString();
    for (const item of decryptedList) {
      updateStmt.run(encryptPayloadWithKey(item.payload, newKey), now, item.id);
    }
    setSetting('master_password_salt', newAuthSalt);
    setSetting('master_password_enc_salt', newEncSalt);
    setSetting('master_password_hash', newHash);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    newKey.fill(0);
    throw err;
  }

  if (unlockedEncryptionKey) unlockedEncryptionKey.fill(0);
  unlockedEncryptionKey = newKey;
  addLog('security', 'vault', 'Master password updated and all stored credentials re-encrypted.');
}

function encryptPayloadWithKey(payload: SecretPayload, key: Buffer): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('base64')}:${authTag.toString('base64')}:${ciphertext.toString('base64')}`;
}

function decryptPayloadWithKey(encoded: string, key: Buffer): SecretPayload {
  const parts = encoded.split(':');
  if (parts.length !== 3) {
    throw new Error('Corrupted encrypted payload format.');
  }
  const iv = Buffer.from(parts[0], 'base64');
  const authTag = Buffer.from(parts[1], 'base64');
  const ciphertext = Buffer.from(parts[2], 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  return JSON.parse(plaintext) as SecretPayload;
}

export function listCredentials(profileId: string): StoredCredential[] {
  const rows = db
    .prepare('SELECT * FROM credentials WHERE profile_id = ? ORDER BY updated_at DESC')
    .all(profileId) as Array<Record<string, unknown>>;

  return rows.map((r) => {
    const base: StoredCredential = {
      id: String(r.id),
      profile_id: String(r.profile_id),
      label: String(r.label),
      site_url: String(r.site_url),
      auto_login: Boolean(r.auto_login),
      locked: !unlockedEncryptionKey,
      created_at: String(r.created_at),
      updated_at: String(r.updated_at),
    };
    if (unlockedEncryptionKey) {
      try {
        const dec = decryptPayloadWithKey(String(r.encrypted_payload), unlockedEncryptionKey);
        base.username = dec.username;
        base.user_id = dec.user_id;
        base.password = dec.password;
      } catch {
        base.locked = true;
      }
    }
    return base;
  });
}

export function getDecryptedCredentialById(credentialId: string): (StoredCredential & SecretPayload) | null {
  if (!unlockedEncryptionKey) {
    throw new Error('Vault is locked. Unlock with Master Password first.');
  }
  const r = db.prepare('SELECT * FROM credentials WHERE id = ?').get(credentialId) as
    | Record<string, unknown>
    | undefined;
  if (!r) return null;
  const dec = decryptPayloadWithKey(String(r.encrypted_payload), unlockedEncryptionKey);
  return {
    id: String(r.id),
    profile_id: String(r.profile_id),
    label: String(r.label),
    site_url: String(r.site_url),
    username: dec.username,
    user_id: dec.user_id,
    password: dec.password,
    auto_login: Boolean(r.auto_login),
    locked: false,
    created_at: String(r.created_at),
    updated_at: String(r.updated_at),
  };
}

export function saveCredential(input: {
  profile_id: string;
  label: string;
  site_url: string;
  username: string;
  user_id: string;
  password: string;
  auto_login?: boolean;
}): StoredCredential {
  if (!unlockedEncryptionKey) {
    throw new Error('Vault is locked. Unlock or set up Master Password before saving credentials.');
  }
  const id = `cred_${crypto.randomBytes(6).toString('hex')}`;
  const now = new Date().toISOString();
  const encrypted = encryptPayloadWithKey(
    {
      username: input.username,
      user_id: input.user_id,
      password: input.password,
    },
    unlockedEncryptionKey,
  );
  db.prepare(
    `INSERT INTO credentials (id, profile_id, label, site_url, encrypted_payload, auto_login, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, input.profile_id, input.label, input.site_url, encrypted, input.auto_login ? 1 : 0, now, now);

  addLog('security', 'vault', `Saved AES-256-GCM encrypted credential "${input.label}".`, input.profile_id);
  return listCredentials(input.profile_id).find((c) => c.id === id)!;
}

export function updateCredential(
  credentialId: string,
  input: {
    label: string;
    site_url: string;
    username: string;
    user_id: string;
    password?: string;
    auto_login?: boolean;
  },
): StoredCredential {
  if (!unlockedEncryptionKey) {
    throw new Error('Vault is locked. Unlock with Master Password before editing credentials.');
  }
  const existing = getDecryptedCredentialById(credentialId);
  if (!existing) {
    throw new Error('Credential not found.');
  }
  const encrypted = encryptPayloadWithKey(
    {
      username: input.username,
      user_id: input.user_id,
      password: input.password !== undefined && input.password !== '' ? input.password : existing.password,
    },
    unlockedEncryptionKey,
  );
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE credentials SET label = ?, site_url = ?, encrypted_payload = ?, auto_login = ?, updated_at = ? WHERE id = ?`,
  ).run(input.label, input.site_url, encrypted, input.auto_login ? 1 : 0, now, credentialId);

  addLog('security', 'vault', `Updated encrypted credential "${input.label}".`, existing.profile_id);
  return listCredentials(existing.profile_id).find((c) => c.id === credentialId)!;
}

export function deleteCredential(credentialId: string): void {
  const row = db.prepare('SELECT profile_id, label FROM credentials WHERE id = ?').get(credentialId) as
    | { profile_id: string; label: string }
    | undefined;
  db.prepare('DELETE FROM credentials WHERE id = ?').run(credentialId);
  if (row) {
    addLog('security', 'vault', `Deleted credential "${row.label}".`, row.profile_id);
  }
}
