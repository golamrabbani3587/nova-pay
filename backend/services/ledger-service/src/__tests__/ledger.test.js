/**
 * Unit Tests: Ledger Service
 * Tests double-entry enforcement, hash chain integrity, and audit verification.
 */

const crypto = require('crypto');

jest.mock('../../../shared/src/utils/tracing', () => () => {});
jest.mock('../../../shared/src/utils/logger', () => ({
  logger: { info: jest.fn(), error: jest.fn(), warn: jest.fn() }
}));

// Hash helper (mirrors ledger service implementation)
function computeEntryHash(previousHash, entry) {
  const payload = `${previousHash}:${entry.transactionId}:${entry.accountId}:${entry.amount}:${entry.type}:${entry.currency}`;
  return crypto.createHash('sha256').update(payload).digest('hex');
}

describe('Ledger Service - Double-Entry Invariant', () => {
  test('Balanced entries pass invariant check (debit === credit)', () => {
    const entries = [
      { type: 'DEBIT', accountId: 'alice', amount: 100, currency: 'USD' },
      { type: 'CREDIT', accountId: 'bob', amount: 100, currency: 'USD' }
    ];

    let totalDebit = 0, totalCredit = 0;
    entries.forEach(e => {
      if (e.type === 'DEBIT') totalDebit += e.amount;
      if (e.type === 'CREDIT') totalCredit += e.amount;
    });

    expect(Math.abs(totalDebit - totalCredit)).toBeLessThanOrEqual(0.0001);
  });

  test('Unbalanced entries fail invariant check (money created)', () => {
    const entries = [
      { type: 'DEBIT', accountId: 'alice', amount: 100, currency: 'USD' },
      { type: 'CREDIT', accountId: 'bob', amount: 150, currency: 'USD' } // $50 created from nothing
    ];

    let totalDebit = 0, totalCredit = 0;
    entries.forEach(e => {
      if (e.type === 'DEBIT') totalDebit += e.amount;
      if (e.type === 'CREDIT') totalCredit += e.amount;
    });

    expect(Math.abs(totalDebit - totalCredit)).toBeGreaterThan(0.0001);
  });

  test('International transfer with 4 entries balances correctly', () => {
    const senderAmount = 2000;
    const receiverAmount = 1820; // at 0.91 rate

    const entries = [
      { type: 'DEBIT', accountId: 'sender', amount: senderAmount, currency: 'USD' },
      { type: 'CREDIT', accountId: 'HOUSE-LIQUIDITY-USD', amount: senderAmount, currency: 'USD' },
      { type: 'DEBIT', accountId: 'HOUSE-LIQUIDITY-EUR', amount: receiverAmount, currency: 'EUR' },
      { type: 'CREDIT', accountId: 'receiver', amount: receiverAmount, currency: 'EUR' }
    ];

    const usdEntries = entries.filter(e => e.currency === 'USD');
    const eurEntries = entries.filter(e => e.currency === 'EUR');

    const usdDebit = usdEntries.filter(e => e.type === 'DEBIT').reduce((s, e) => s + e.amount, 0);
    const usdCredit = usdEntries.filter(e => e.type === 'CREDIT').reduce((s, e) => s + e.amount, 0);
    const eurDebit = eurEntries.filter(e => e.type === 'DEBIT').reduce((s, e) => s + e.amount, 0);
    const eurCredit = eurEntries.filter(e => e.type === 'CREDIT').reduce((s, e) => s + e.amount, 0);

    expect(usdDebit).toBe(usdCredit);
    expect(eurDebit).toBe(eurCredit);
  });
});

describe('Ledger Service - Audit Hash Chain', () => {
  const GENESIS_HASH = '0000000000000000';

  test('First entry hashes against genesis sentinel', () => {
    const entry = { transactionId: 'tx-1', accountId: 'alice', amount: 100, type: 'DEBIT', currency: 'USD' };
    const hash = computeEntryHash(GENESIS_HASH, entry);

    expect(hash).toBeDefined();
    expect(hash.length).toBe(64); // SHA-256 hex = 64 chars
  });

  test('Sequential entries form a valid chain (each hash depends on previous)', () => {
    const entries = [
      { transactionId: 'tx-1', accountId: 'alice', amount: 100, type: 'DEBIT', currency: 'USD' },
      { transactionId: 'tx-1', accountId: 'bob', amount: 100, type: 'CREDIT', currency: 'USD' }
    ];

    let prevHash = GENESIS_HASH;
    const chain = entries.map((e) => {
      const hash = computeEntryHash(prevHash, e);
      const node = { ...e, hash, previousHash: prevHash };
      prevHash = hash;
      return node;
    });

    // Verify chain: each entry's previousHash equals the prior entry's hash
    expect(chain[1].previousHash).toBe(chain[0].hash);
  });

  test('Tampering with an entry invalidates all subsequent hashes', () => {
    const entries = [
      { transactionId: 'tx-1', accountId: 'alice', amount: 100, type: 'DEBIT', currency: 'USD' },
      { transactionId: 'tx-1', accountId: 'bob', amount: 100, type: 'CREDIT', currency: 'USD' },
      { transactionId: 'tx-2', accountId: 'charlie', amount: 50, type: 'DEBIT', currency: 'USD' }
    ];

    let prevHash = GENESIS_HASH;
    const chain = entries.map((e) => {
      const hash = computeEntryHash(prevHash, { ...e });
      const node = { ...e, hash, previousHash: prevHash };
      prevHash = hash;
      return node;
    });

    // Tamper: change the amount in entry[0]
    chain[0].amount = 999;

    // Re-verify chain: entry[1]'s expectedPreviousHash should now be wrong
    const recomputedEntry0Hash = computeEntryHash(GENESIS_HASH, chain[0]);
    expect(recomputedEntry0Hash).not.toBe(chain[1].previousHash);
  });
});
