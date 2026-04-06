const pino = require('pino');

// Production-grade JSON logging only to ensure stability across all environments
const logger = pino({
  level: process.env.LOG_LEVEL || 'info',
  base: {
    service: process.env.SERVICE_NAME || 'unknown-service',
  },
  timestamp: pino.stdTimeFunctions.isoTime,
});

/**
 * Custom request logging context provider
 * @param {string} requestId 
 * @param {string} userId 
 * @param {string} transactionId 
 */
function createRequestContext(requestId, userId, transactionId) {
  return logger.child({
    requestId,
    userId,
    transactionId,
  });
}

module.exports = { logger, createRequestContext };
