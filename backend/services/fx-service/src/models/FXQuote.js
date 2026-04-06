const mongoose = require('mongoose');

const FXQuoteSchema = new mongoose.Schema({
  quoteId: { 
    type: String, 
    required: true, 
    index: { unique: true } 
  },
  fromCurrency: { 
    type: String, 
    required: true 
  },
  toCurrency: { 
    type: String, 
    required: true 
  },
  amount: { 
    type: Number, 
    required: true 
  },
  rate: { 
    type: Number, 
    required: true 
  },
  expiresAt: { 
    type: Date, 
    required: true,
    index: { expireAfterSeconds: 0 } // TTL index
  },
  status: { 
    type: String, 
    enum: ['OPEN', 'USED', 'EXPIRED'], 
    default: 'OPEN' 
  }
}, { timestamps: true });

module.exports = mongoose.model('FXQuote', FXQuoteSchema);
