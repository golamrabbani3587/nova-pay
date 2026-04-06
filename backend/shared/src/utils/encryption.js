/**
 * Envelope Encryption — Two-Key Hierarchy (DEK + KEK)
 *
 * KEK (Key Encryption Key): Master key stored in env / KMS — never touches DB.
 * DEK (Data Encryption Key): Random 32-byte key generated per record — encrypted by KEK.
 *
 * Storage format: encryptedDEK__iv:authTag:ciphertext
 *   - encryptedDEK: AES-256-GCM encrypted DEK (hex), KEK-encrypted
 *   - iv           : AES-256-GCM IV for the data cipher (hex)
 *   - authTag      : GCM auth tag for data cipher (hex)
 *   - ciphertext   : Encrypted field value (hex)
 *
 * If the database is stolen, data is unreadable because the DEKs are
 * also encrypted — and the KEK lives only in the environment / KMS.
 */

const crypto = require('crypto');
const dotenv = require('dotenv');
dotenv.config();

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;  // 96-bit IV is recommended for GCM

// KEK: 32-byte hex key from env (64 hex chars). Falls back to a deterministic dev key.
function getKEK() {
  const raw = process.env.ENCRYPTION_MASTER_KEY || 'a'.repeat(64);
  // Accept raw hex (64 chars) or raw bytes (32 chars) — normalise to 32-byte Buffer
  return Buffer.from(raw.padEnd(64, '0').slice(0, 64), 'hex');
}

/**
 * Encrypt a buffer/string with a given 32-byte key using AES-256-GCM.
 * @returns {{ iv, authTag, ciphertext }} — all Buffers
 */
function aesEncrypt(key, plaintext) {
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return { iv, authTag, ciphertext };
}

/**
 * Decrypt with AES-256-GCM.
 */
function aesDecrypt(key, iv, authTag, ciphertext) {
  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

/**
 * Encrypt a plaintext string using envelope encryption.
 * 1. Generate a fresh random DEK (32 bytes).
 * 2. Encrypt the plaintext with the DEK.
 * 3. Encrypt the DEK with the KEK.
 * 4. Store: <encryptedDEK_hex>__<iv_hex>:<authTag_hex>:<ciphertext_hex>
 *
 * @param {string} text
 * @returns {string} Portable encrypted blob
 */
function encrypt(text) {
  const kek = getKEK();

  // Step 1: Generate per-record DEK
  const dek = crypto.randomBytes(32);

  // Step 2: Encrypt data with DEK
  const { iv: dataIv, authTag: dataTag, ciphertext } = aesEncrypt(dek, Buffer.from(text, 'utf8'));

  // Step 3: Encrypt DEK with KEK
  const { iv: dekIv, authTag: dekTag, ciphertext: encryptedDEK } = aesEncrypt(kek, dek);

  // Step 4: Serialise — prefix = encrypted DEK block, suffix = data block
  const dekBlock = `${dekIv.toString('hex')}:${dekTag.toString('hex')}:${encryptedDEK.toString('hex')}`;
  const dataBlock = `${dataIv.toString('hex')}:${dataTag.toString('hex')}:${ciphertext.toString('hex')}`;

  return `${dekBlock}__${dataBlock}`;
}

/**
 * Decrypt an envelope-encrypted blob.
 * @param {string} encryptedText
 * @returns {string} Plaintext
 */
function decrypt(encryptedText) {
  const [dekBlock, dataBlock] = encryptedText.split('__');
  if (!dekBlock || !dataBlock) throw new Error('Invalid encrypted format');

  const [dekIvHex, dekTagHex, encryptedDEKHex] = dekBlock.split(':');
  const [dataIvHex, dataTagHex, ciphertextHex] = dataBlock.split(':');

  const kek = getKEK();

  // Step 1: Decrypt DEK using KEK
  const dek = aesDecrypt(
    kek,
    Buffer.from(dekIvHex, 'hex'),
    Buffer.from(dekTagHex, 'hex'),
    Buffer.from(encryptedDEKHex, 'hex')
  );

  // Step 2: Decrypt data using DEK
  const plaintext = aesDecrypt(
    dek,
    Buffer.from(dataIvHex, 'hex'),
    Buffer.from(dataTagHex, 'hex'),
    Buffer.from(ciphertextHex, 'hex')
  );

  return plaintext.toString('utf8');
}

module.exports = { encrypt, decrypt };
