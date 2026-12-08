/* Exercise the new auth pieces without touching Mongo or the network. */
const path = require("path");
process.chdir(path.resolve(__dirname, ".."));
require("dotenv").config();

const assert = require("assert");
let pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); console.log("  \u2713 " + name); pass++; }
  catch (e) { console.log("  \u2717 " + name + "\n      " + e.message); fail++; }
}

const { signToken, verifyToken, tokenFromRequest } = require("../utils/jwt");

console.log("utils/jwt");
let token;
t("signs a token for a farmer", () => {
  token = signToken({ _id: "65f000000000000000000001", email: "a@b.com", userType: "coffee_grower" }, "farmer");
  assert(typeof token === "string" && token.split(".").length === 3, "not a JWT");
});
t("verifies it back with the right claims", () => {
  const p = verifyToken(token);
  assert(p, "verify returned null");
  assert.strictEqual(p.sub, "65f000000000000000000001");
  assert.strictEqual(p.role, "farmer");
  assert.strictEqual(p.email, "a@b.com");
});
t("rejects a tampered token", () => {
  const bad = token.slice(0, -3) + "aaa";
  assert.strictEqual(verifyToken(bad), null);
});
t("rejects a token signed with another secret", () => {
  const jwt = require("jsonwebtoken");
  const other = jwt.sign({ sub: "x", role: "admin" }, "not-the-real-secret");
  assert.strictEqual(verifyToken(other), null);
});
t("returns null for junk and for nothing", () => {
  assert.strictEqual(verifyToken("abc"), null);
  assert.strictEqual(verifyToken(""), null);
  assert.strictEqual(verifyToken(null), null);
});
t("reads Bearer out of the header, case-insensitively", () => {
  assert.strictEqual(tokenFromRequest({ headers: { authorization: "Bearer xyz" } }), "xyz");
  assert.strictEqual(tokenFromRequest({ headers: { authorization: "bearer  xyz " } }), "xyz");
  assert.strictEqual(tokenFromRequest({ headers: {} }), null);
  assert.strictEqual(tokenFromRequest({ headers: { authorization: "Basic xyz" } }), null);
});

/* --- middleware, both modes --- */
function loadAuth(enforce) {
  delete require.cache[require.resolve("../middleware/auth")];
  const before = process.env.AUTH_ENFORCE;
  process.env.AUTH_ENFORCE = enforce ? "true" : "false";
  const m = require("../middleware/auth");
  process.env.AUTH_ENFORCE = before;
  return m;
}
function run(mw, req) {
  let nexted = false, status = null, body = null;
  const res = {
    status(c) { status = c; return this; },
    json(b) { body = b; return this; },
  };
  mw(req, res, () => { nexted = true; });
  return { nexted, status, body };
}
const req = (path, tok) => ({
  path, originalUrl: "/api" + path, method: "GET",
  params: {}, body: {},
  headers: tok ? { authorization: "Bearer " + tok } : {},
});

console.log("\nmiddleware/auth — attachUser");
const lenient = loadAuth(false);
t("attaches the payload when the token is good", () => {
  const r = req("/farmer/profile", token);
  run(lenient.attachUser, r);
  assert(r.auth && r.auth.role === "farmer", "auth not attached");
  assert.strictEqual(r.userId, "65f000000000000000000001");
});
t("sets auth to null when there is no token, and still calls next", () => {
  const r = req("/farmer/profile");
  const out = run(lenient.attachUser, r);
  assert.strictEqual(r.auth, null);
  assert(out.nexted, "did not call next");
});

console.log("\nmiddleware/auth — AUTH_ENFORCE off (the deploy-safe default)");
t("lets an unauthenticated protected call through", () => {
  const r = req("/bids/all");
  r.auth = null;
  const out = run(lenient.requireAuth, r);
  assert(out.nexted, "blocked a call while enforcement is off");
  assert.strictEqual(out.status, null);
});
t("ownerOnly does not block either", () => {
  const r = req("/farmer/profile/SOMEONE-ELSE");
  r.auth = { sub: "me", role: "farmer" };
  r.params = { id: "SOMEONE-ELSE" };
  assert(run(lenient.ownerOnly("id"), r).nexted);
});

console.log("\nmiddleware/auth — AUTH_ENFORCE on");
const strict = loadAuth(true);
t("401s an unauthenticated protected call", () => {
  const r = req("/bids/all");
  r.auth = null;
  const out = run(strict.requireAuth, r);
  assert(!out.nexted, "let it through");
  assert.strictEqual(out.status, 401);
  assert.strictEqual(out.body.code, "NO_TOKEN");
});
t("allows an authenticated call", () => {
  const r = req("/bids/all");
  r.auth = { sub: "u1", role: "trader" };
  assert(run(strict.requireAuth, r).nexted);
});
t("still allows every public path without a token", () => {
  const publicPaths = [
    "/login", "/signup", "/vendorlogin", "/loginfarmer", "/registerfarmer",
    "/traderlogin", "/traderregister", "/farmer/login/send-otp",
    "/farmer/login/verify-otp", "/farmer/forgot-password/reset",
    "/trader/login/verify-otp", "/aadhaar/callback", "/gst/verify",
    "/getallcategory", "/getallweightunits", "/banner", "/settings",
  ];
  publicPaths.forEach((p) => {
    const r = req(p);
    r.auth = null;
    const out = run(strict.requireAuth, r);
    assert(out.nexted, "BLOCKED public path " + p);
  });
});
t("blocks a non-owner from someone else's id", () => {
  const r = req("/farmer/updateprofile/OTHER");
  r.auth = { sub: "ME", role: "farmer" };
  r.params = { id: "OTHER" };
  const out = run(strict.ownerOnly("id"), r);
  assert(!out.nexted, "let a non-owner through");
  assert.strictEqual(out.status, 403);
  assert.strictEqual(out.body.code, "NOT_OWNER");
});
t("lets the owner through", () => {
  const r = req("/farmer/updateprofile/ME");
  r.auth = { sub: "ME", role: "farmer" };
  r.params = { id: "ME" };
  assert(run(strict.ownerOnly("id"), r).nexted);
});
t("lets an admin act on anyone", () => {
  const r = req("/farmer/updateprofile/OTHER");
  r.auth = { sub: "ADMIN", role: "admin" };
  r.params = { id: "OTHER" };
  assert(run(strict.ownerOnly("id"), r).nexted);
});
t("requireRole blocks the wrong role and allows the right one", () => {
  const r1 = req("/admin/thing"); r1.auth = { sub: "u", role: "farmer" };
  const o1 = run(strict.requireRole("admin"), r1);
  assert(!o1.nexted && o1.status === 403 && o1.body.code === "WRONG_ROLE");
  const r2 = req("/admin/thing"); r2.auth = { sub: "u", role: "admin" };
  assert(run(strict.requireRole("admin"), r2).nexted);
});

console.log("\n" + (fail ? "\u2717 " + fail + " FAILED, " : "") + pass + " passed");
process.exit(fail ? 1 : 0);
