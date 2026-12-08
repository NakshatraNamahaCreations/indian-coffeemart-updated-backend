const jwt = require("jsonwebtoken");
const FarmerSubscription = require("../Modal/FarmerSubscription");
const TraderSubscription = require("../Modal/TraderSubscription");
const Farmer = require("../Modal/Farmer");
const Trader = require("../Modal/Trader");
const appleIAP = require("../utils/appleIAP");

/**
 * Handle Apple App Store Server Notifications
 * POST /api/payments/apple/notifications
 *
 * Apple sends these notifications when subscription events occur:
 * - SUBSCRIBED: New purchase
 * - DID_RENEW: Automatic renewal occurred
 * - EXPIRED: Subscription expired
 * - REVOKE: User revoked
 * - CANCEL: User cancelled
 * - DID_FAIL_TO_RENEW: Renewal failed
 */
exports.handleNotification = async (req, res) => {
  try {
    const { signedPayload } = req.body;

    if (!signedPayload) {
      return res.status(400).json({
        success: false,
        message: "Missing signedPayload in request",
      });
    }

    console.log("📩 Apple notification received");

    // Decode the JWT (Apple signs these, so we trust them)
    // In production, you should verify the signature using Apple's public key
    let decodedPayload;
    try {
      decodedPayload = jwt.decode(signedPayload);
    } catch (err) {
      console.error("❌ Failed to decode Apple payload:", err.message);
      return res.status(400).json({
        success: false,
        message: "Invalid payload format",
      });
    }

    if (!decodedPayload) {
      return res.status(400).json({
        success: false,
        message: "Failed to decode payload",
      });
    }

    const { notificationType, data } = decodedPayload;
    console.log("🔔 Notification type:", notificationType);

    if (!data || !data.signedTransactionInfo) {
      console.warn("⚠️ No transaction data in notification");
      return res.json({ success: true, message: "Notification received" });
    }

    // Decode transaction info
    let transactionInfo;
    try {
      transactionInfo = jwt.decode(data.signedTransactionInfo);
    } catch (err) {
      console.error("❌ Failed to decode transaction:", err.message);
      return res.status(400).json({
        success: false,
        message: "Invalid transaction format",
      });
    }

    const {
      originalTransactionId,
      transactionId,
      bundleId,
      productId,
      purchaseDate,
      expiresDate,
      revocationDate,
    } = transactionInfo;

    console.log("📋 Transaction details:", {
      originalTransactionId,
      transactionId,
      bundleId,
      productId,
      notificationType,
    });

    // Handle different notification types
    switch (notificationType) {
      case "SUBSCRIBED":
      case "DID_RENEW":
        await handleRenewal(
          originalTransactionId,
          transactionId,
          bundleId,
          expiresDate
        );
        break;

      case "EXPIRED":
      case "DID_FAIL_TO_RENEW":
        await handleExpiration(originalTransactionId, bundleId);
        break;

      case "REVOKE":
      case "CANCEL":
        await handleRevocation(originalTransactionId, bundleId);
        break;

      default:
        console.log("⚠️ Unknown notification type:", notificationType);
    }

    return res.json({
      success: true,
      message: `Notification ${notificationType} processed`,
    });
  } catch (err) {
    console.error("❌ Error handling Apple notification:", err.message);
    // Still return 200 to acknowledge receipt (Apple expects this)
    return res.status(200).json({
      success: false,
      message: err.message,
    });
  }
};

/**
 * Handle subscription renewal
 */
async function handleRenewal(originalTransactionId, transactionId, bundleId, expiresDate) {
  try {
    console.log("🔄 Processing renewal for transaction:", originalTransactionId);

    // Find subscription by original transaction ID
    const isFarmer = bundleId === (process.env.APPLE_BUNDLE_ID || "com.indiancoffeefarmer");
    const SubscriptionModel = isFarmer ? FarmerSubscription : TraderSubscription;

    const subscription = await SubscriptionModel.findOne({
      appleOriginalTransactionId: originalTransactionId,
    });

    if (!subscription) {
      console.warn("⚠️ Subscription not found for transaction:", originalTransactionId);
      return;
    }

    // Update with new transaction ID and expiry date
    subscription.appleTransactionId = transactionId;
    subscription.status = "completed";
    subscription.expiresAt = new Date(expiresDate);
    await subscription.save();

    console.log("✅ Subscription renewed:", subscription._id);
  } catch (err) {
    console.error("❌ Error handling renewal:", err.message);
  }
}

/**
 * Handle subscription expiration
 */
async function handleExpiration(originalTransactionId, bundleId) {
  try {
    console.log("⏰ Processing expiration for transaction:", originalTransactionId);

    const isFarmer = bundleId === (process.env.APPLE_BUNDLE_ID || "com.indiancoffeefarmer");
    const SubscriptionModel = isFarmer ? FarmerSubscription : TraderSubscription;

    const subscription = await SubscriptionModel.findOne({
      appleOriginalTransactionId: originalTransactionId,
    });

    if (!subscription) {
      console.warn("⚠️ Subscription not found for transaction:", originalTransactionId);
      return;
    }

    subscription.status = "expired";
    await subscription.save();

    console.log("✅ Subscription marked as expired:", subscription._id);
  } catch (err) {
    console.error("❌ Error handling expiration:", err.message);
  }
}

/**
 * Handle subscription revocation
 */
async function handleRevocation(originalTransactionId, bundleId) {
  try {
    console.log("🔓 Processing revocation for transaction:", originalTransactionId);

    const isFarmer = bundleId === (process.env.APPLE_BUNDLE_ID || "com.indiancoffeefarmer");
    const SubscriptionModel = isFarmer ? FarmerSubscription : TraderSubscription;

    const subscription = await SubscriptionModel.findOne({
      appleOriginalTransactionId: originalTransactionId,
    });

    if (!subscription) {
      console.warn("⚠️ Subscription not found for transaction:", originalTransactionId);
      return;
    }

    subscription.status = "cancelled";
    await subscription.save();

    console.log("✅ Subscription marked as cancelled:", subscription._id);
  } catch (err) {
    console.error("❌ Error handling revocation:", err.message);
  }
}

module.exports = exports;
