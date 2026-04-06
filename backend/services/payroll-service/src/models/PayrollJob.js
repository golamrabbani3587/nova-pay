const mongoose = require('mongoose');

const PayrollJobSchema = new mongoose.Schema({
  jobId: { 
    type: String, 
    required: true, 
    index: { unique: true } 
  },
  employerId: { 
    type: String, 
    required: true, 
    index: true 
  },
  status: { 
    type: String, 
    enum: ['PENDING', 'PROCESSING', 'COMPLETED', 'FAILED'], 
    default: 'PENDING' 
  },
  totalAmount: { 
    type: Number, 
    required: true 
  },
  employeeCount: { 
    type: Number, 
    required: true 
  },
  processedCount: { 
    type: Number, 
    default: 0 
  },
  results: { 
    type: Array, 
    default: [] 
  }
}, { timestamps: true });

module.exports = mongoose.model('PayrollJob', PayrollJobSchema);
