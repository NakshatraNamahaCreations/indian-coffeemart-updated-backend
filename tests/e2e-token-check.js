/* End-to-end check of the token path against the locally running server. */
const path = require("path");
process.chdir(path.resolve(__dirname, ".."));
require("dotenv").config();
const http = require("http");
const { signToken, verifyToken } = require("../utils/jwt");

const token = signToken({ _id: "65f000000000000000000001", email: "t@t.com" }, "farmer");
console.log("token chars        :", token.length);
console.log("token is header-safe:", /^[A-Za-z0-9._-]+$/.test(token));
console.log("verifies back      :", !!verifyToken(token));
console.log();

function call(label, pathname, headers) {
  return new Promise((resolve) => {
    const req = http.request(
      { host: "127.0.0.1", port: 8080, path: pathname, method: "GET", headers: headers || {} },
      (res) => {
        let body = "";
        res.on("data", (d) => (body += d));
        res.on("end", () => {
          console.log(label);
          console.log("   status :", res.statusCode);
          console.log("   bytes  :", body.length);
          console.log("   start  :", body.slice(0, 90).replace(/\s+/g, " ") || "(empty)");
          console.log();
          resolve();
        });
      }
    );
    req.on("error", (e) => { console.log(label + "\n   ERROR  : " + e.message + "\n"); resolve(); });
    req.end();
  });
}

(async () => {
  await call("GET /test", "/test");
  await call("GET /api/bids/all   (no token)", "/api/bids/all");
  await call("GET /api/bids/all   (with token)", "/api/bids/all", { Authorization: "Bearer " + token });
  await call("GET /api/bids/all   (garbage token)", "/api/bids/all", { Authorization: "Bearer not-a-real-token" });
})();
