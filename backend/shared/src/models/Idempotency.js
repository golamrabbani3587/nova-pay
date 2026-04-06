const mongoose = require('mongoose');

const IdempotencySchema = new mongoose.Schema({
  key: { 
    type: String, 
    required: true, 
    index: { unique: true } 
  },
  responseBody: { 
    type: mongoose.Schema.Types.Mixed, 
    default: null 
  },
  responseStatus: { 
    type: Number, 
    default: null 
  },
  payloadHash: { 
    type: String, 
    required: true 
  },
  status: { 
    type: String, 
    enum: ['STARTED', 'COMPLETED', 'FAILED'], 
    default: 'STARTED' 
  },
  // Store original request time explicitly so the middleware can check the 24h window
  // even after the TTL might not have fired yet.
  requestedAt: {
    type: Date,
    default: Date.now
  },
  // TTL index: MongoDB auto-deletes after 48 hours (to ensure we can still
  // catch Scenario D: client retrying at 30h gets "expired window" error).
  // The middleware enforces the 24h business rule; the DB uses 48h for cleanup.
  createdAt: { 
    type: Date, 
    default: Date.now, 
    expires: 172800 // 48 hours in seconds (cleanup after 2x the window)
  }
}, { timestamps: false });

module.exports = mongoose.model('Idempotency', IdempotencySchema);
