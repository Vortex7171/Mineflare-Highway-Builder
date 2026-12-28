import { app, safeStorage } from 'electron';
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

let memoryPassword = '';

function vaultPath(): string {
  return join(app.getPath('userData'), 'server-login.enc');
}

export function isSecureVaultAvailable(): boolean {
  if (!safeStorage.isEncryptionAvailable()) return false;
  const backend = safeStorage.getSelectedStorageBackend?.() ?? 'unknown';
  return backend !== 'basic_text';
}

export function hasStoredServerPassword(): boolean {
  return memoryPassword.length > 0 || existsSync(vaultPath());
}

export function readServerPassword(): string {
  if (memoryPassword) return memoryPassword;
  if (!existsSync(vaultPath()) || !isSecureVaultAvailable()) return '';
  try {
    memoryPassword = safeStorage.decryptString(readFileSync(vaultPath()));
    return memoryPassword;
  } catch {
    return '';
  }
}

export function saveServerPassword(password: string): { persisted: boolean; secureVaultAvailable: boolean } {
  if (password.length > 128 || /[\\r\\n\\0]/.test(password)) {
    throw new Error('Server passwords must be 128 characters or fewer and cannot contain line breaks.');
  }
  memoryPassword = password;
  if (!password) return { persisted: false, secureVaultAvailable: isSecureVaultAvailable() };
  if (!isSecureVaultAvailable()) return { persisted: false, secureVaultAvailable: false };
  const directory = app.getPath('userData');
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const path = vaultPath();
  const temporary = `${path}.tmp`;
  const encrypted = safeStorage.encryptString(password);
  writeFileSync(temporary, encrypted, { mode: 0o600 });
  renameSync(temporary, path);
  return { persisted: true, secureVaultAvailable: true };
}

export function clearServerPassword(): void {
  memoryPassword = '';
  try {
    if (existsSync(vaultPath())) unlinkSync(vaultPath());
  } catch {
    // Do not surface file contents or credential-related details.
  }
}
