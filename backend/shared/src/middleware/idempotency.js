const crypto = require('crypto');
const Idempotency = require('../models/Idempotency');
const { logger } = require('../utils/logger');

const IDEMPOTENCY_WINDOW_MS = 24 * 60 * 60 * 1000; // 24 hours

/**
 * Middleware to handle idempotency using Idempotency-Key header.
 * Ensures consistent responses for retried requests and prevents side effects.
 *
 * Scenario A: First time - Store 'STARTED' status and proceed.
 * Scenario B: Concurrent race - MongoDB unique index ensures only one writer. Others get 409.
 * Scenario C: Already STARTED (processing) - return 409 so caller knows to wait.
 * Scenario D: Key found but older than 24h - reject with 400 (expired window).
 * Scenario E: Same key + different payload hash - reject with 400 (payload mismatch).
 */
async function idempotencyMiddleware(req, res, next) {
  const key = req.header('Idempotency-Key') || req.header('X-Idempotency-Key');

  if (!key) {
    return next(); // No key provided — pass through
  }

  const payloadHash = crypto.createHash('sha256').update(JSON.stringify(req.body)).digest('hex');

  try {
    const existing = await Idempotency.findOne({ key });

    if (existing) {
      // --- Scenario D: Key exists but the 24h processing window has expired ---
      const ageMs = Date.now() - new Date(existing.requestedAt).getTime();
      if (ageMs > IDEMPOTENCY_WINDOW_MS) {
        return res.status(400).json({
          error: 'Idempotency Window Expired',
          message: 'This idempotency key is older than 24 hours. The processing window has closed. Do not retry this request.'
        });
      }

      // --- Scenario E: Payload mismatch ---
      if (existing.payloadHash !== payloadHash) {
        return res.status(400).json({
          error: 'Idempotency Payload Mismatch',
          message: 'Same Idempotency-Key received with a different request body. This indicates a client bug.'
        });
      }

      // --- Scenario A/B: Already completed — return cached response ---
      if (existing.status === 'COMPLETED') {
        return res.status(existing.responseStatus).json(existing.responseBody);
      }

      // --- Scenario C: Still in progress ---
      if (existing.status === 'STARTED') {
        return res.status(409).json({
          error: 'Processing Conflict',
          message: 'A request with this idempotency key is currently being processed. Retry after a short delay.'
        });
      }
    }

    // --- First-time request: atomically insert record ---
    // MongoDB unique index on 'key' guarantees only one concurrent writer succeeds.
    await Idempotency.create({
      key,
      payloadHash,
      status: 'STARTED',
      requestedAt: new Date()
    });

    // Patch res.json to capture the response and persist it
    const originalJson = res.json.bind(res);
    res.json = function (data) {
      const responseStatus = res.statusCode;

      Idempotency.findOneAndUpdate(
        { key },
        {
          status: responseStatus < 400 ? 'COMPLETED' : 'FAILED',
          responseStatus,
          responseBody: data
        },
        { new: true }
      ).catch(err => logger.error('Failed to update idempotency record', err));

      return originalJson(data);
    };

    next();
  } catch (error) {
    // --- Scenario B: Race condition — duplicate key error from MongoDB unique index ---
    if (error.code === 11000) {
      return res.status(409).json({
        error: 'Duplicate Request',
        message: 'A concurrent request with the same idempotency key was received. Exactly one is being processed.'
      });
    }
    logger.error('Idempotency middleware error:', error);
    return res.status(500).json({
      error: 'Idempotency Error',
      message: error.message
    });
  }
}

module.exports = idempotencyMiddleware;
