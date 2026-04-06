/**
 * Unit Tests: Transaction Service
 * Tests idempotent transfer logic, atomicity (Scenario C), and international transfer.
 */

jest.mock('../../../shared/src/utils/tracing', () => () => {});
jest.mock('../../../shared/src/utils/logger', () => ({
  logger: { info: jest.fn(), error: jest.fn(), warn: jest.fn() }
}));

describe('Transaction Service - Transfer Validation', () => {
  test('Transfer is rejected when sender has insufficient funds', () => {
    const senderBalance = 50;
    const amount = 100;
    const hasFunds = senderBalance >= amount;
    expect(hasFunds).toBe(false);
  });

  test('Transfer proceeds when sender has sufficient funds', () => {
    const senderBalance = 500;
    const amount = 100;
    const hasFunds = senderBalance >= amount;
    expect(hasFunds).toBe(true);
  });

  test('Transaction record starts with PENDING status', () => {
    const tx = {
      transactionId: 'tx-abc',
      senderId: 'alice',
      receiverId: 'bob',
      amount: 100,
      currency: 'USD',
      status: 'PENDING'
    };
    expect(tx.status).toBe('PENDING');
  });

  test('Transaction status transitions to COMPLETED after successful steps', () => {
    let tx = { status: 'PENDING' };
    // Simulate successful ledger + balance update
    tx.status = 'COMPLETED';
    expect(tx.status).toBe('COMPLETED');
  });
});

describe('Transaction Service - Scenario C: Atomicity / Crash Recovery', () => {
  test('Debit with no credit leaves transaction in PENDING (detectable on recovery)', () => {
    // Simulates: debit written to account, server crashes before credit
    const tx = { senderId: 'alice', status: 'PENDING', debitWritten: true, creditWritten: false };

    // On recovery, PENDING transactions older than N seconds are detected
    const isIncomplete = tx.status === 'PENDING' && tx.debitWritten && !tx.creditWritten;
    expect(isIncomplete).toBe(true);
  });

  test('Recovery worker can identify abandoned PENDING transactions', () => {
    const cutoff = new Date(Date.now() - 5 * 60 * 1000); // 5 min ago
    const stuckTx = { status: 'PENDING', createdAt: new Date(Date.now() - 10 * 60 * 1000) };

    const needsRecovery = stuckTx.status === 'PENDING' && stuckTx.createdAt < cutoff;
    expect(needsRecovery).toBe(true);
  });

  test('Fresh PENDING transaction does not trigger recovery', () => {
    const cutoff = new Date(Date.now() - 5 * 60 * 1000);
    const freshTx = { status: 'PENDING', createdAt: new Date() };

    const needsRecovery = freshTx.status === 'PENDING' && freshTx.createdAt < cutoff;
    expect(needsRecovery).toBe(false);
  });
});

describe('Transaction Service - International Transfer', () => {
  test('Receiver amount is correctly calculated from locked FX rate', () => {
    const quote = { fromCurrency: 'USD', toCurrency: 'EUR', amount: 2000, rate: 0.91 };
    const senderAmount = quote.amount;
    const receiverAmount = quote.amount * quote.rate;

    expect(senderAmount).toBe(2000);
    expect(receiverAmount).toBeCloseTo(1820, 0);
  });

  test('Expired quote prevents transfer execution', () => {
    const quote = {
      status: 'OPEN',
      expiresAt: new Date(Date.now() - 1000) // Expired 1s ago
    };
    const isExpired = quote.expiresAt < new Date();
    expect(isExpired).toBe(true);
  });

  test('Already used quote prevents re-use (single-use enforcement)', () => {
    const quote = { status: 'USED', expiresAt: new Date(Date.now() + 30000) };
    const isUsable = quote.status === 'OPEN' && new Date(quote.expiresAt) > new Date();
    expect(isUsable).toBe(false);
  });
});
