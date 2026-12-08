const mongoose = require("mongoose");

const farmerSubscriptionSchema = new mongoose.Schema(
  {
    farmerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Farmer",
      required: true,
    },
    planId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Plan",
      required: true,
    },
    planName: {
      type: String,
      default: "",
    },
    amount: {
      type: Number,
      default: 0,
    },
    bidLimitCount: {
      type: Number,
      required: true,
    },
    startDate: {
      type: Date,
      default: Date.now,
    },
    endDate: {
      type: Date,
    },
    razorpayOrderId: {
      type: String,
      required: true,
      unique: true,
    },
    razorpayPaymentId: {
      type: String,
      default: null,
    },
    razorpaySignature: {
      type: String,
      default: null,
    },
    status: {
      type: String,
      enum: ["pending", "completed", "expired", "cancelled"],
      default: "pending",
    },

    paymentProvider: {
      type: String,
      enum: ["razorpay", "apple_iap"],
      default: "razorpay",
    },
    platform: {
      type: String,
      enum: ["android", "ios", "web"],
    },
    paymentStatus: {
      type: String,
      enum: ["pending", "completed", "failed"],
      default: "pending",
    },
    subscriptionStatus: {
      type: String,
      enum: ["active", "inactive", "expired", "cancelled"],
      default: "active",
    },
    appleProductId: {
      type: String,
    },
    appleTransactionId: {
      type: String,
      index: true,
    },
    appleReceipt: {
      type: String,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("FarmerSubscription", farmerSubscriptionSchema);
