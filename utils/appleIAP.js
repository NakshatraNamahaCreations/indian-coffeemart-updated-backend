

const jwt = require("jsonwebtoken");
const axios = require("axios");

/**
 * Apple App Store Server API Integration
 * Verifies IAP transactions using JWT authentication
 */

const APPLE_API_URLS = {
  sandbox: "https://api.storekit-sandbox.itunes.apple.com",
  production: "https://api.storekit.itunes.apple.com",
};

/**
 * Generate JWT token for Apple App Store Server API (ES256)
 * @param {string} bundleId - App bundle id (required as `bid` claim by the Server API)
 */
const generateAppleJWT = (bundleId) => {
  const issuerId = process.env.APPLE_ISSUER_ID;
  const keyId = process.env.APPLE_KEY_ID;
  // Convert literal "\n" (from .env) into real newlines so the PEM is valid.
  const privateKey = (process.env.APPLE_PRIVATE_KEY || "").replace(/\\n/g, "\n");

  if (!issuerId || !keyId || !privateKey) {
    throw new Error(
      "Missing Apple IAP configuration: APPLE_ISSUER_ID, APPLE_KEY_ID, APPLE_PRIVATE_KEY"
    );
  }

  if (!bundleId) {
    throw new Error("bundleId is required to generate Apple JWT (bid claim)");
  }

  const payload = {
    iss: issuerId,
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 3600, // 1 hour
    aud: "appstoreconnect-v1",
    bid: bundleId, // ✅ REQUIRED for App Store Server API
  };

  try {
    return jwt.sign(payload, privateKey, {
      algorithm: "ES256",
      keyid: keyId,
      header: {
        alg: "ES256",
        kid: keyId,
        typ: "JWT",
      },
    });
  } catch (err) {
    throw new Error(`Failed to generate Apple JWT: ${err.message}`);
  }
};

/**
 * Verify Apple IAP transaction
 */
exports.verifyTransaction = async (transactionId, productId, bundleId) => {
  if (!transactionId || !productId || !bundleId) {
    throw new Error("transactionId, productId, and bundleId are required");
  }

  const environment = (process.env.APPLE_ENVIRONMENT || "Sandbox").toLowerCase();
  const apiUrl = APPLE_API_URLS[environment] || APPLE_API_URLS.sandbox;

  try {
    const token = generateAppleJWT(bundleId); // ✅ pass bundleId

    const url = `${apiUrl}/inApps/v1/transactions/${transactionId}`;

    console.log("🍎 Verifying Apple transaction:", {
      transactionId,
      productId,
      bundleId,
      environment,
      url,
    });

    const response = await axios.get(url, {
      headers: {
        Authorization: `Bearer ${token}`,
        "User-Agent": "Indian Coffee Marketplace IAP Verification",
      },
      timeout: 10000,
    });

    if (!response.data) {
      throw new Error("Empty response from Apple API");
    }

    const transaction = response.data.signedTransactionInfo
      ? jwt.decode(response.data.signedTransactionInfo)
      : response.data;

    console.log("✅ Apple transaction verified:", {
      productId: transaction.productId,
      transactionId: transaction.transactionId,
      originalTransactionId: transaction.originalTransactionId,
      bundleId: transaction.bundleId,
    });

    // Validate transaction details
    if (transaction.bundleId !== bundleId) {
      throw new Error(
        `Bundle ID mismatch: expected ${bundleId}, got ${transaction.bundleId}`
      );
    }

    if (transaction.productId !== productId) {
      throw new Error(
        `Product ID mismatch: expected ${productId}, got ${transaction.productId}`
      );
    }

    if (transaction.revocationDate) {
      throw new Error("Transaction has been revoked");
    }

    return {
      success: true,
      transactionId: transaction.transactionId,
      originalTransactionId: transaction.originalTransactionId,
      productId: transaction.productId,
      bundleId: transaction.bundleId,
      purchaseDate: transaction.purchaseDate,
      expiresDate: transaction.expiresDate,
      environment: transaction.environment || environment,
      rawTransaction: transaction,
    };
  } catch (err) {
    console.error("❌ Apple transaction verification failed:", {
      error: err.message,
      transactionId,
      productId,
      status: err.response?.status,
      data: err.response?.data,
    });

    throw new Error(`Apple IAP verification failed: ${err.message}`);
  }
};

/**
 * Decode signed transaction info from Apple (server notifications)
 */
exports.decodeSignedTransaction = (signedTransactionInfo) => {
  try {
    return jwt.decode(signedTransactionInfo);
  } catch (err) {
    throw new Error(`Failed to decode Apple transaction: ${err.message}`);
  }
};

/**
 * Get transaction history from Apple (optional)
 */
exports.getTransactionHistory = async (originalTransactionId, bundleId) => {
  const environment = (process.env.APPLE_ENVIRONMENT || "Sandbox").toLowerCase();
  const apiUrl = APPLE_API_URLS[environment] || APPLE_API_URLS.sandbox;

  try {
    const token = generateAppleJWT(bundleId); // ✅ pass bundleId
    const url = `${apiUrl}/inApps/v1/history/${originalTransactionId}`;

    const response = await axios.get(url, {
      headers: { Authorization: `Bearer ${token}` },
      timeout: 10000,
    });

    return {
      success: true,
      transactions: response.data.signedTransactions || [],
    };
  } catch (err) {
    console.error("❌ Failed to get transaction history:", err.message);
    throw err;
  }
};

module.exports = exports;

