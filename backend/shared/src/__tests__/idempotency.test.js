/**
 * Unit Tests: Idempotency Middleware
 * Tests all 5 scenarios defined in decisions.md
 */

const crypto = require('crypto');

// Mock dependencies before requiring middleware
jest.mock('../../../shared/src/models/Idempotency');
jest.mock('../../../shared/src/utils/logger', () => ({
  logger: { info: jest.fn(), error: jest.fn(), warn: jest.fn() }
}));

const Idempotency = require('../../../shared/src/models/Idempotency');
const idempotencyMiddleware = require('../../../shared/src/middleware/idempotency');

function buildReqRes(body = { amount: 500 }, key = 'test-key-abc') {
  const req = {
    header: jest.fn((h) => h === 'Idempotency-Key' ? key : null),
    body
  };
  const res = {
    statusCode: 201,
    status: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis()
  };
  const next = jest.fn();
  return { req, res, next };
}

function hashBody(body) {
  return crypto.createHash('sha256').update(JSON.stringify(body)).digest('hex');
}

describe('Idempotency Middleware', () => {
  beforeEach(() => jest.clearAllMocks());

  test('Scenario A: First request proceeds, record created with STARTED status', async () => {
    Idempotency.findOne.mockResolvedValue(null);
    Idempotency.create.mockResolvedValue({});

    const { req, res, next } = buildReqRes();
    await idempotencyMiddleware(req, res, next);

    expect(Idempotency.create).toHaveBeenCalledWith(
      expect.objectContaining({ key: 'test-key-abc', status: 'STARTED' })
    );
    expect(next).toHaveBeenCalled();
  });

  test('Scenario A: Duplicate completed request returns cached response, no double-debit', async () => {
    Idempotency.findOne.mockResolvedValue({
      key: 'test-key-abc',
      payloadHash: hashBody({ amount: 500 }),
      status: 'COMPLETED',
      responseStatus: 201,
      responseBody: { status: 'COMPLETED', transactionId: 'tx-123' },
      requestedAt: new Date() // Fresh, within 24h
    });

    const { req, res, next } = buildReqRes();
    await idempotencyMiddleware(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith({ status: 'COMPLETED', transactionId: 'tx-123' });
  });

  test('Scenario B: Concurrent race — MongoDB 11000 duplicate key error returns 409', async () => {
    Idempotency.findOne.mockResolvedValue(null);
    const mongoError = new Error('Duplicate key');
    mongoError.code = 11000;
    Idempotency.create.mockRejectedValue(mongoError);

    const { req, res, next } = buildReqRes();
    await idempotencyMiddleware(req, res, next);

    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ error: 'Duplicate Request' })
    );
  });

  test('Scenario C: Request still STARTED returns 409 conflict', async () => {
    Idempotency.findOne.mockResolvedValue({
      key: 'test-key-abc',
      payloadHash: hashBody({ amount: 500 }),
      status: 'STARTED',
      requestedAt: new Date()
    });

    const { req, res, next } = buildReqRes();
    await idempotencyMiddleware(req, res, next);

    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ error: 'Processing Conflict' })
    );
    expect(next).not.toHaveBeenCalled();
  });

  test('Scenario D: Key older than 24h is rejected with 400 expired window error', async () => {
    const oldDate = new Date(Date.now() - 25 * 60 * 60 * 1000); // 25 hours ago
    Idempotency.findOne.mockResolvedValue({
      key: 'test-key-abc',
      payloadHash: hashBody({ amount: 500 }),
      status: 'COMPLETED',
      responseStatus: 201,
      responseBody: {},
      requestedAt: oldDate
    });

    const { req, res, next } = buildReqRes();
    await idempotencyMiddleware(req, res, next);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ error: 'Idempotency Window Expired' })
    );
    expect(next).not.toHaveBeenCalled();
  });

  test('Scenario E: Same key with different payload returns 400 payload mismatch', async () => {
    Idempotency.findOne.mockResolvedValue({
      key: 'test-key-abc',
      payloadHash: hashBody({ amount: 500 }), // Original payload was $500
      status: 'COMPLETED',
      responseStatus: 201,
      responseBody: {},
      requestedAt: new Date()
    });

    // Client now sends $800 with same key
    const { req, res, next } = buildReqRes({ amount: 800 });
    await idempotencyMiddleware(req, res, next);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ error: 'Idempotency Payload Mismatch' })
    );
    expect(next).not.toHaveBeenCalled();
  });
});
