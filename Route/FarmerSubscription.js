const router = require("express").Router();
const {
  createOrder,
  verifyPayment,
  getSubscriptionHistory,
  getCurrentSubscription,
  verifyApplePayment
} = require("../Controller/FarmerSubscription");

router.post("/create-order", createOrder);
router.post("/verify-payment", verifyPayment);
router.get("/history/:farmerId", getSubscriptionHistory);
router.get("/current/:farmerId", getCurrentSubscription);
router.post("/apple/verify", verifyApplePayment);

module.exports = router;
