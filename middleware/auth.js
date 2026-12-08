/**
 * Authentication middleware.
 *
 * ──────────────────────────────────────────────────────────────────────────
 *  IMPORTANT — why this does not reject requests by default
 * ──────────────────────────────────────────────────────────────────────────
 *  Versions of the apps already on people's phones (Seller 2.8, Buyer 2.8)
 *  send no token at all. If this middleware started returning 401 the moment
 *  it was deployed, every one of those users would be locked out until they
 *  updated — and a Play Store rollout reaches people over days, not minutes.
 *
 *  So enforcement is behind a switch:
 *
 *      AUTH_ENFORCE=false   (default)  tokens are read and attached when
 *                                      present; requests without one still
 *                                      go through. Nothing breaks.
 *      AUTH_ENFORCE=true               a valid token is required on every
 *                                      protected route.
 *
 *  Roll out in that order: deploy this with the flag off, ship the app and
 *  web updates that send tokens, watch the "no token" warnings in the logs
 *  fall to near zero, then flip the flag.
 */
const { verifyToken, tokenFromRequest } = require("../utils/jwt");

const ENFORCE = String(process.env.AUTH_ENFORCE).toLowerCase() === "true";

/**
 * Routes that must work without a token, even once enforcement is on:
 * logging in, signing up, OTP, password reset, payment callbacks, and the
 * catalogue the apps load on their splash screen before anyone signs in.
 *
 * Matched against req.path with the /api prefix already stripped by Express.
 */
const PUBLIC_PATTERNS = [
    /^\/?test$/,

    // sign-in and sign-up, all four account types
    /login/i,
    /signup/i,
    /register/i,
    /^\/?vendorlogin$/i,

    // OTP and password reset
    /otp/i,
    /forgot-password/i,

    // third-party callbacks and verification hops
    /^\/?aadhaar\//i,
    /\/callback$/i,
    /\/verify$/i,
    /verify-payment/i,
    /^\/?gst\//i,

    // Upload helpers. These are used during sign-up, to attach KYC documents
    // before the account exists, so the caller has no token yet.
    /upload-signature$/i,
    /^\/?upload-video$/i,

    // catalogue and public content the splash screen loads before login
    /^\/?getall(category|subcategory|subsubcategory|weightunits)/i,
    /^\/?banner/i,
    /^\/?farmerbanner/i,
    /^\/?settings/i,
    /^\/?market-price-time/i,
    /^\/?plan\//i,
];

function isPublic(req) {
    const p = req.path || "";
    return PUBLIC_PATTERNS.some((re) => re.test(p));
}

/**
 * Reads the bearer token if there is one and hangs the result on the request.
 * Never rejects. Mount this once, globally, before the routes.
 *
 *   req.auth   { sub, role, email, userType }  or  null
 *   req.userId the authenticated user's id, or undefined
 */
function attachUser(req, res, next) {
    const token = tokenFromRequest(req);
    const payload = token ? verifyToken(token) : null;
    req.auth = payload;
    if (payload) req.userId = payload.sub;
    next();
}

/**
 * Requires a valid token — but only once AUTH_ENFORCE is on. Until then it
 * logs the unauthenticated call and lets it through, so the existing apps
 * keep working while the new ones roll out.
 */
function requireAuth(req, res, next) {
    if (req.auth) return next();
    if (isPublic(req)) return next();

    if (!ENFORCE) {
        console.warn("⚠️  no token: " + req.method + " " + req.originalUrl + "  (allowed, AUTH_ENFORCE is off)");
        return next();
    }

    return res.status(401).json({
        success: false,
        message: "Authentication required. Please sign in again.",
        code: "NO_TOKEN",
    });
}

/**
 * Restricts a route to particular roles, e.g. requireRole("admin", "vendor").
 * Like requireAuth, it only bites when AUTH_ENFORCE is on.
 */
function requireRole(...roles) {
    return function (req, res, next) {
        if (!ENFORCE) return next();
        if (!req.auth) {
            return res.status(401).json({ success: false, message: "Authentication required.", code: "NO_TOKEN" });
        }
        if (!roles.includes(req.auth.role)) {
            return res.status(403).json({
                success: false,
                message: "You do not have permission to do that.",
                code: "WRONG_ROLE",
            });
        }
        next();
    };
}

/**
 * For routes that take a user id in the path or body: refuses when the token
 * belongs to somebody else. This is what actually closes the hole where
 * knowing another userId let you act as that user.
 *
 *   router.get("/profile/:id", ownerOnly("id"), ctrl.getById)
 */
function ownerOnly(paramName) {
    const key = paramName || "id";
    return function (req, res, next) {
        if (!ENFORCE) return next();
        if (!req.auth) {
            return res.status(401).json({ success: false, message: "Authentication required.", code: "NO_TOKEN" });
        }
        if (req.auth.role === "admin" || req.auth.role === "vendor") return next();

        const claimed = String(req.params[key] || req.body[key] || req.body.userId || "");
        if (claimed && claimed !== String(req.auth.sub)) {
            return res.status(403).json({
                success: false,
                message: "You do not have permission to do that.",
                code: "NOT_OWNER",
            });
        }
        next();
    };
}

module.exports = { attachUser, requireAuth, requireRole, ownerOnly, isPublic, ENFORCE };
