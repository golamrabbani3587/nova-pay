const mongoose = require('mongoose');
const { logger } = require('./logger');

/**
 * Common MongoDB Connection Handler
 * @param {string} uri - MongoDB URI
 */
async function connectDB(uri) {
  try {
    await mongoose.connect(uri, {
      useNewUrlParser: true,
      useUnifiedTopology: true,
      serverSelectionTimeoutMS: 5000, // Timeout after 5s
    });
    logger.info('MongoDB Connected successfully');
  } catch (error) {
    logger.error('Failed to connect to MongoDB', error);
    process.exit(1);
  }
}

/**
 * Execute a function within a MongoDB Session (Atomic Transaction)
 * @param {Function} callback - Function that takes session as argument
 */
async function runInTransaction(callback) {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const result = await callback(session);
    await session.commitTransaction();
    return result;
  } catch (error) {
    await session.abortTransaction();
    logger.error(error, 'Transaction aborted due to error');
    throw error;
  } finally {
    session.endSession();
  }
}

module.exports = { connectDB, runInTransaction };
