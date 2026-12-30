const mongoose = require('mongoose');

const AtmRecordSchema = new mongoose.Schema({
  customerId: {
    type: String,
    required: true,
    trim: true,
    uppercase: true,
    match: /^[A-Z0-9]+$/
  },
  customerName: {
    type: String,
    required: true,
    trim: true,
    uppercase: true
  },
  accountLast4: {
    type: String,
    default: '',
    trim: true,
    validate: {
      validator: (value) => value === '' || /^\d{4}$/.test(value),
      message: 'Last 4 digits must be 4 digits'
    }
  },
  fullAccountNumber: {
    type: String,
    default: '',
    trim: true,
    validate: {
      validator: (value) => value === '' || /^\d{14}$/.test(value),
      message: 'Full account number must be 14 digits'
    }
  },
  productCode: {
    type: String,
    default: '',
    trim: true,
    validate: {
      validator: (value) => value === '' || /^\d{2}$/.test(value),
      message: 'Product code must be 2 digits'
    }
  },
  trackingId: {
    type: String,
    required: true,
    trim: true,
    match: /^\d+$/
  },
  mobileNumber: {
    type: String,
    default: '',
    trim: true,
    validate: {
      validator: (value) => value === '' || /^\+91\d{10}$/.test(value),
      message: 'Mobile number must be +91 followed by 10 digits'
    }
  },
  comments: {
    type: String,
    default: '',
    trim: true
  },
  status: {
    type: String,
    enum: ['in_custody', 'collected'],
    default: 'in_custody'
  },
  collectedAt: {
    type: Date,
    default: null
  }
}, { timestamps: true });

AtmRecordSchema.index({ customerId: 1 });
AtmRecordSchema.index({ customerName: 1 });
AtmRecordSchema.index({ accountLast4: 1 });
AtmRecordSchema.index({ fullAccountNumber: 1 });
AtmRecordSchema.index({ trackingId: 1 });
AtmRecordSchema.index({ mobileNumber: 1 });
AtmRecordSchema.index({ status: 1 });

module.exports = mongoose.model('AtmRecord', AtmRecordSchema);
