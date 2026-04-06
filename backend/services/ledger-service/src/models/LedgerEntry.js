const mongoose = require('mongoose');

const LedgerEntrySchema = new mongoose.Schema({
  transactionId: { 
    type: String, 
    required: true, 
    index: true 
  },
  accountId: { 
    type: String, 
    required: true, 
    index: true 
  },
  amount: { 
    type: Number, 
    required: true 
  },
  type: { 
    type: String, 
    enum: ['DEBIT', 'CREDIT'], 
    required: true 
  },
  currency: { 
    type: String, 
    required: true 
  },
  lockedRate: {
    type: Number,
    default: null  // Populated for cross-currency entries
  },
  metadata: { 
    type: Map, 
    of: String 
  },
  // --- Audit Hash Chain (Tamper Detection) ---
  // Each entry hashes: previousHash + transactionId + accountId + amount + type + currency
  hash: {
    type: String,
    required: true
  },
  previousHash: {
    type: String,
    default: '0000000000000000' // Genesis block sentinel
  },
  sequenceNumber: {
    type: Number,
    required: true,
    index: true
  }
}, { timestamps: true });

// Compound index (can be expanded later, but sequenceNumber: 1 is redundant)
// LedgerEntrySchema.index({ sequenceNumber: 1 });

module.exports = mongoose.model('LedgerEntry', LedgerEntrySchema);
