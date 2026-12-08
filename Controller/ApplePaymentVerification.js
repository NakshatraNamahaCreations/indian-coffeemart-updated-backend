const Payment = require("../Modal/Payment");
const Plan = require("../Modal/Plan");
const Farmer = require("../Modal/Farmer");
const Trader = require("../Modal/Trader");
const appleIAP = require("../utils/appleIAP");

/**
 * Unified Apple In-App Purchase Verification Endpoint
 * POST /api/payments/apple/verify
 *
 * Verifies Apple IAP transaction and activates subscription/plan
 * Works for both farmers and traders
 */
exports.verifyApplePayment = async (req, res) => {
  try {
    const {
      userId,
      userType,
      planId,
      productId,
      transactionId,
      platform,
      paymentProvider,
    } = req.body;

    // Validate required fields
    if (!userId || !userType || !planId || !productId || !transactionId) {
      return res.status(400).json({
        success: false,
        message: "Missing required fields: userId, userType, planId, productId, transactionId",
      });
    }

    // Validate platform and payment provider
    if (platform !== "ios" || paymentProvider !== "apple_iap") {
      return res.status(400).json({
        success: false,
        message: "Invalid platform or paymentProvider. Expected: platform=ios, paymentProvider=apple_iap",
      });
    }

    // Validate userType
    if (!["Farmer", "Trader"].includes(userType)) {
      return res.status(400).json({
        success: false,
        message: "Invalid userType. Expected: Farmer or Trader",
      });
    }

    console.log("🔄 Apple Payment Verification Request:", {
      userId,
      userType,
      planId,
      productId,
      transactionId,
    });

    // Verify user exists
    const UserModel = userType === "Farmer" ? Farmer : Trader;
    const user = await UserModel.findById(userId);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: `${userType} not found`,
      });
    }

    // Fetch and validate plan
    const plan = await Plan.findById(planId);
    if (!plan) {
      return res.status(404).json({
        success: false,
        message: "Plan not found",
      });
    }

    if (!plan.isActive) {
      return res.status(400).json({
        success: false,
        message: "Plan is not active",
      });
    }

    // Validate plan is for the correct user type
    if (
      (userType === "Farmer" && plan.planFor !== "farmer") ||
      (userType === "Trader" && plan.planFor !== "trader")
    ) {
      return res.status(400).json({
        success: false,
        message: `This plan is not available for ${userType}s`,
      });
    }

    // Check if transaction already processed
    const existingPayment = await Payment.findOne({
      appleTransactionId: transactionId,
    });
    if (existingPayment) {
      return res.status(400).json({
        success: false,
        message: "This transaction has already been processed",
      });
    }

    // Determine bundle ID based on user type
    const bundleId =
      userType === "Farmer"
        ? process.env.APPLE_BUNDLE_ID || "com.indiancoffeefarmer"
        : process.env.APPLE_BUNDLE_ID_TRADER || "com.indiancoffeetrader";

    // Verify transaction with Apple
    console.log("📱 Verifying Apple transaction...");
    const appleTransaction = await appleIAP.verifyTransaction(
      transactionId,
      productId,
      bundleId
    );

    console.log("✅ Apple transaction verified successfully");

    // Create payment record
    const payment = await Payment.create({
      userId,
      userType,
      planId,
      amount: plan.price,
      platform: "ios",
      paymentProvider: "apple_iap",
      paymentStatus: "success",
      appleProductId: productId,
      appleTransactionId: appleTransaction.transactionId,
      appleOriginalTransactionId: appleTransaction.originalTransactionId,
      appleEnvironment: appleTransaction.environment,
      subscriptionStatus: "active",
      subscriptionStartDate: new Date(),
      subscriptionEndDate: appleTransaction.expiresDate || null,
      rawAppleTransaction: appleTransaction.rawTransaction,
      purpose: "SUBSCRIPTION",
    });

    console.log("💾 Payment record created:", payment._id);

    // Update user's bid limit (for both farmers and traders)
    if (plan.count > 0) {
      const previousLimit = user.bidLimit || 0;
      const newLimit = previousLimit + plan.count;
      user.bidLimit = newLimit;
      await user.save();
      console.log(
        `✅ User bid limit updated: ${previousLimit} + ${plan.count} = ${newLimit}`
      );
    }

    return res.status(200).json({
      success: true,
      message: "Apple payment verified and subscription activated successfully",
      paymentId: payment._id,
      newBidLimit: user.bidLimit || 0,
      planName: plan.planName,
      subscriptionStatus: "active",
      subscriptionStartDate: payment.subscriptionStartDate,
      subscriptionEndDate: payment.subscriptionEndDate,
    });
  } catch (err) {
    console.error("❌ Error in verifyApplePayment:", err.message);

    // Check if it's an Apple verification error
    if (err.message.includes("Apple")) {
      return res.status(400).json({
        success: false,
        message: `Apple verification failed: ${err.message}`,
      });
    }

    return res.status(500).json({
      success: false,
      message: err.message || "Payment verification failed",
    });
  }
};

/**
 * Apple Server Notification Webhook Handler
 * POST /api/payments/apple/notifications
 *
 * Handles subscription lifecycle events from Apple:
 * - SUBSCRIBED
 * - DID_RENEW
 * - EXPIRED
 * - REFUND
 * - REVOKE
 * - CANCEL
 */
exports.handleAppleNotification = async (req, res) => {
  try {
    const { signedPayload } = req.body;

    if (!signedPayload) {
      return res.status(400).json({
        success: false,
        message: "signedPayload is required",
      });
    }

    console.log("🔔 Received Apple notification webhook");

    // Decode the Apple-signed payload
    const payload = appleIAP.decodeSignedTransaction(signedPayload);

    const {
      notificationType,
      subtype,
      data: { signedTransactionInfo, signedRenewalInfo },
    } = payload;

    console.log("📋 Notification Details:", {
      notificationType,
      subtype,
    });

    // Decode transaction and renewal info
    const transaction = signedTransactionInfo
      ? appleIAP.decodeSignedTransaction(signedTransactionInfo)
      : null;
    const renewalInfo = signedRenewalInfo
      ? appleIAP.decodeSignedTransaction(signedRenewalInfo)
      : null;

    if (!transaction) {
      return res.status(400).json({
        success: false,
        message: "Invalid notification payload",
      });
    }

    // Find payment by originalTransactionId
    const payment = await Payment.findOne({
      appleOriginalTransactionId: transaction.originalTransactionId,
    });

    if (!payment) {
      console.warn("⚠️  Payment not found for originalTransactionId:", transaction.originalTransactionId);
      // Still return 200 to acknowledge receipt from Apple
      return res.status(200).json({
        success: false,
        message: "Payment record not found",
      });
    }

    console.log("✅ Payment record found:", payment._id);

    // Handle notification types
    switch (notificationType) {
      case "SUBSCRIBED":
      case "DID_RENEW":
        // Subscription activated or renewed
        payment.subscriptionStatus = "active";
        payment.subscriptionStartDate = new Date(transaction.purchaseDate);
        if (transaction.expiresDate) {
          payment.subscriptionEndDate = new Date(transaction.expiresDate);
        }
        payment.paymentStatus = "success";
        console.log("✅ Subscription activated/renewed");
        break;

      case "EXPIRED":
        // Subscription expired
        payment.subscriptionStatus = "expired";
        payment.subscriptionEndDate = new Date(transaction.expiresDate);
        console.log("⏰ Subscription expired");
        break;

      case "REFUND":
        // Payment refunded
        payment.paymentStatus = "refunded";
        payment.subscriptionStatus = "refunded";
        console.log("💰 Payment refunded");
        break;

      case "REVOKE":
      case "CANCEL":
        // Subscription revoked or cancelled
        payment.subscriptionStatus = "cancelled";
        console.log("❌ Subscription cancelled/revoked");
        break;

      default:
        console.log("⚠️  Unknown notification type:", notificationType);
    }

    // Save updated payment record
    await payment.save();
    console.log("💾 Payment record updated");

    // Return 200 to acknowledge receipt from Apple
    return res.status(200).json({
      success: true,
      message: "Notification processed successfully",
    });
  } catch (err) {
    console.error("❌ Error handling Apple notification:", err.message);
    // Return 200 even on error to avoid Apple retries
    return res.status(200).json({
      success: false,
      message: "Notification processing failed",
    });
  }
};

/**
 * Get payment history for a user
 * GET /api/payments/apple/history/:userId
 */
exports.getPaymentHistory = async (req, res) => {
  try {
    const { userId } = req.params;
    const { userType } = req.query;

    if (!userId) {
      return res.status(400).json({
        success: false,
        message: "userId is required",
      });
    }

    const query = { userId };
    if (userType) {
      query.userType = userType;
    }

    const payments = await Payment.find(query)
      .populate("planId", "planName price")
      .sort({ createdAt: -1 });

    return res.json({
      success: true,
      data: payments,
    });
  } catch (err) {
    console.error("Error fetching payment history:", err.message);
    return res.status(500).json({
      success: false,
      message: err.message,
    });
  }
};

/**
 * Get current subscription status
 * GET /api/payments/apple/status/:userId
 */
exports.getSubscriptionStatus = async (req, res) => {
  try {
    const { userId } = req.params;
    const { userType } = req.query;

    if (!userId) {
      return res.status(400).json({
        success: false,
        message: "userId is required",
      });
    }

    const query = {
      userId,
      subscriptionStatus: "active",
    };

    if (userType) {
      query.userType = userType;
    }

    const activePayment = await Payment.findOne(query)
      .populate("planId")
      .sort({ createdAt: -1 });

    if (!activePayment) {
      return res.json({
        success: true,
        hasActiveSubscription: false,
        data: null,
      });
    }

    return res.json({
      success: true,
      hasActiveSubscription: true,
      data: {
        paymentId: activePayment._id,
        planName: activePayment.planId?.planName,
        subscriptionStartDate: activePayment.subscriptionStartDate,
        subscriptionEndDate: activePayment.subscriptionEndDate,
        platform: activePayment.platform,
      },
    });
  } catch (err) {
    console.error("Error fetching subscription status:", err.message);
    return res.status(500).json({
      success: false,
      message: err.message,
    });
  }
};
