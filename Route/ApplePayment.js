const router = require("express").Router();
const {
  verifyApplePayment,
  handleAppleNotification,
  getPaymentHistory,
  getSubscriptionStatus,
} = require("../Controller/ApplePaymentVerification");

/**
 * Apple In-App Purchase Routes
 * Base path: /api/payments/apple
 */

// Verify Apple IAP transaction and activate subscription
router.post("/verify", verifyApplePayment);

// Apple Server Notification Webhook
router.post("/notifications", handleAppleNotification);

// Get payment history for a user
router.get("/history/:userId", getPaymentHistory);

// Get current subscription status
router.get("/status/:userId", getSubscriptionStatus);

module.exports = router;
