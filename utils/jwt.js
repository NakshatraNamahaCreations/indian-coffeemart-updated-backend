/**
 * JWT signing and verification.
 *
 * One secret, one token shape. Everything that issues a token goes through
 * signToken() so the payload stays consistent across farmer, trader, vendor
 * and admin logins.
 */
const jwt = require("jsonwebtoken");

const SECRET = process.env.JWT_SECRET;
const EXPIRES_IN = process.env.JWT_EXPIRES_IN || "30d";

if (!SECRET) {
    // Loud on boot rather than silent at the first login.
    console.error(
        "⚠️  JWT_SECRET is not set in .env. Tokens cannot be issued or verified.\n" +
        "    Generate one with:  node -e \"console.log(require('crypto').randomBytes(48).toString('hex'))\""
    );
}

/**
 * @param {object} user   a Farmer / Trader / Vendor / Admin document
 * @param {string} role   "farmer" | "trader" | "vendor" | "admin"
 */
function signToken(user, role) {
    if (!SECRET) throw new Error("JWT_SECRET is not configured");
    const payload = {
        sub: String(user._id),
        role,
        // handy for logging and for the apps, never trusted for authorisation
        email: user.email || undefined,
        userType: user.userType || undefined,
    };
    return jwt.sign(payload, SECRET, { expiresIn: EXPIRES_IN });
}

/**
 * Returns the decoded payload, or null if the token is missing, malformed,
 * expired or signed with a different secret. Never throws.
 */
function verifyToken(token) {
    if (!SECRET || !token) return null;
    try {
        return jwt.verify(token, SECRET);
    } catch (err) {
        return null;
    }
}

/** Pulls the raw token out of an Authorization: Bearer <token> header. */
function tokenFromRequest(req) {
    const header = req.headers.authorization || req.headers.Authorization || "";
    const match = /^Bearer\s+(.+)$/i.exec(String(header).trim());
    return match ? match[1].trim() : null;
}

module.exports = { signToken, verifyToken, tokenFromRequest, EXPIRES_IN };
