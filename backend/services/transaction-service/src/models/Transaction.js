const mongoose = require('mongoose');

const TransactionSchema = new mongoose.Schema({
  transactionId: { 
    type: String, 
    required: true, 
    index: { unique: true } 
  },
  senderId: { 
    type: String, 
    required: true 
  },
  receiverId: { 
    type: String, 
    required: true 
  },
  amount: { 
    type: Number, 
    required: true 
  },
  currency: { 
    type: String, 
    required: true 
  },
  status: { 
    type: String, 
    enum: ['PENDING', 'COMPLETED', 'FAILED'], 
    default: 'PENDING' 
  },
  type: { 
    type: String, 
    enum: ['LOCAL', 'INTERNATIONAL'], 
    default: 'LOCAL' 
  },
  quoteId: { 
    type: String 
  },
  idempotencyKey: { 
    type: String, 
    required: true 
  }
}, { timestamps: true });

module.exports = mongoose.model('Transaction', TransactionSchema);
