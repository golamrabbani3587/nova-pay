const mongoose = require('mongoose');

const AccountSchema = new mongoose.Schema({
  userId: { 
    type: String, 
    required: true, 
    index: { unique: true } 
  },
  // Sensitive field example (Encrypted at rest)
  personalData: {
    type: String, // format salt:iv:tag:encryptedData
    required: false
  },
  balance: { 
    type: Number, 
    default: 0, 
    min: 0 
  },
  currency: { 
    type: String, 
    required: true, 
    default: 'USD' 
  },
  status: { 
    type: String, 
    enum: ['ACTIVE', 'SUSPENDED'], 
    default: 'ACTIVE' 
  }
}, { timestamps: true });

module.exports = mongoose.model('Account', AccountSchema);
