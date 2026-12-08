/* Generate a Postman v2.1 collection by parsing the Express backend. */
const fs = require("fs");
const path = require("path");

const BE = path.resolve(__dirname, "..");
const indexSrc = fs.readFileSync(path.join(BE, "index.js"), "utf8");

/* ---- 1. map require-variable -> Route file, and variable -> mount prefix ---- */
const varToFile = {};
const reqRe = /const\s+\{?\s*([A-Za-z_$][\w$]*)\s*\}?\s*=\s*require\(\s*["']\.\/Route\/([^"']+)["']\s*\)/g;
let m;
while ((m = reqRe.exec(indexSrc))) varToFile[m[1]] = m[2].replace(/\.js$/, "") + ".js";

const mounts = []; // { prefix, file }
const useRe = /app\.use\(\s*["']([^"']+)["']\s*,\s*([A-Za-z_$][\w$]*)\s*\)/g;
while ((m = useRe.exec(indexSrc))) {
  const prefix = m[1], v = m[2];
  if (varToFile[v]) mounts.push({ prefix, file: varToFile[v], varName: v });
}

/* ---- 2. helpers to read a controller function body ---- */
const ctrlCache = {};
/* This codebase keeps a lot of dead code commented out, including whole
   `// exports.fn = ...` blocks that shadow the live definition. Strip
   comments before looking anything up. */
function stripComments(s) {
  if (!s) return s;
  s = s.replace(/\/\*[\s\S]*?\*\//g, "");
  return s.split(/\r?\n/).filter((l) => !/^\s*\/\//.test(l)).join("\n");
}
function ctrlSrc(file) {
  if (!(file in ctrlCache)) {
    const p = path.join(BE, "Controller", file);
    ctrlCache[file] = fs.existsSync(p) ? stripComments(fs.readFileSync(p, "utf8")) : null;
  }
  return ctrlCache[file];
}

/* Controllers here use two export styles:
     exports.fn = async (req,res) => {...}            (most files)
     const fn = async (req,res) => {...}; module.exports = { fn }   (Admin, Deleteuser)
   Support both, and stop at whichever declaration comes next. */
function fnBody(src, fnName) {
  if (!src) return null;
  const esc = fnName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const starts = [
    new RegExp("exports\\." + esc + "\\s*="),
    new RegExp("(?:const|let|var)\\s+" + esc + "\\s*=\\s*(?:async\\s*)?\\("),
    new RegExp("(?:async\\s+)?function\\s+" + esc + "\\s*\\("),
  ];
  let start = -1;
  for (const re of starts) {
    const hit = re.exec(src);
    if (hit) { start = hit.index; break; }
  }
  if (start < 0) return null;

  const boundary = /\n(?:exports\.[A-Za-z_$][\w$]*\s*=|(?:const|let|var)\s+[A-Za-z_$][\w$]*\s*=\s*(?:async\s*)?\(|(?:async\s+)?function\s+[A-Za-z_$][\w$]*\s*\(|module\.exports\s*=)/g;
  boundary.lastIndex = start + fnName.length;
  const n = boundary.exec(src);
  return src.slice(start, n ? n.index : src.length);
}

function bodyFields(body) {
  if (!body) return [];
  const out = new Set();
  // const { a, b, c } = req.body
  // [^{};] keeps the match inside ONE destructuring block: with [\s\S] the lazy
  // quantifier happily spans `const { id } = req.params;` into the next `= req.body`.
  const d = /(?:const|let|var)\s*\{([^{};]{0,900}?)\}\s*=\s*req\.body/g;
  let x;
  while ((x = d.exec(body))) {
    x[1].split(",").forEach((raw) => {
      let f = raw.split(":")[0].split("=")[0].trim();
      f = f.replace(/^\.\.\./, "").trim();
      if (/^[A-Za-z_$][\w$]*$/.test(f)) out.add(f);
    });
  }
  // req.body.field
  const dot = /req\.body\??\.([A-Za-z_$][\w$]*)/g;
  while ((x = dot.exec(body))) out.add(x[1]);
  return [...out];
}

/**
 * Fields the handler runs through JSON.parse(), e.g.
 *   gstVerifiedData: gstVerifiedData ? JSON.parse(gstVerifiedData) : undefined
 *   JSON.parse(req.body.productImageUrls)
 * These must be sent as a JSON *string*; a plain word makes the controller
 * throw and the request comes back 500. Found the hard way on registerfarmer.
 */
function jsonParsedFields(body) {
  if (!body) return new Set();
  const out = new Set();
  let x;
  const re = /JSON\.parse\(\s*(?:req\.body\.)?([A-Za-z_$][\w$]*)/g;
  while ((x = re.exec(body))) out.add(x[1]);
  return out;
}

function queryFields(body) {
  if (!body) return [];
  const out = new Set();
  let x;
  const d = /(?:const|let|var)\s*\{([^{};]{0,600}?)\}\s*=\s*req\.query/g;
  while ((x = d.exec(body))) {
    x[1].split(",").forEach((raw) => {
      let f = raw.split(":")[0].split("=")[0].trim();
      if (/^[A-Za-z_$][\w$]*$/.test(f)) out.add(f);
    });
  }
  const dot = /req\.query\??\.([A-Za-z_$][\w$]*)/g;
  while ((x = dot.exec(body))) out.add(x[1]);
  return [...out];
}

/* Some handlers pass the whole body straight into Mongoose
   (`Payment.create(req.body)`), so there is no field list in the controller.
   Fall back to the model's own top-level schema keys. */
const modalCache = {};
function parseModal(modalFile) {
  if (modalFile in modalCache) return modalCache[modalFile];
  const p = path.join(BE, "Modal", modalFile);
  if (!fs.existsSync(p)) return (modalCache[modalFile] = null);
  const src = stripComments(fs.readFileSync(p, "utf8"));
  const s = src.search(/new\s+mongoose\.Schema\s*\(/);
  if (s < 0) return (modalCache[modalFile] = null);
  const openParen = src.indexOf("(", s);
  const endParen = matchEnd(src, openParen, "(", ")");
  const args = src.slice(openParen + 1, endParen);
  const ob = args.indexOf("{");
  const eb = matchEnd(args, ob, "{", "}");
  const def = args.slice(ob + 1, eb);
  const timestamps = /timestamps\s*:\s*true/.test(args.slice(eb + 1));

  const fields = [];
  let i = 0, depth = 0;
  while (i < def.length) {
    const ch = def[i];
    if (ch === "{" || ch === "[") { depth++; i++; continue; }
    if (ch === "}" || ch === "]") { depth--; i++; continue; }
    if (depth === 0 && /[A-Za-z_$]/.test(ch)) {
      const km = def.slice(i).match(/^([A-Za-z_$][\w$]*)\s*:/);
      if (km) {
        const vs = i + km[0].length;
        let j = vs, d = 0, q = null;
        for (; j < def.length; j++) {
          const c = def[j];
          if (q) { if (c === q && def[j - 1] !== "\\") q = null; continue; }
          if (c === '"' || c === "'" || c === "`") { q = c; continue; }
          if (c === "{" || c === "[" || c === "(") d++;
          else if (c === "}" || c === "]" || c === ")") { if (d === 0) break; d--; }
          else if (c === "," && d === 0) break;
        }
        const raw = def.slice(vs, j).trim();
        const isArr = /^\[/.test(raw);
        const core = isArr ? raw.replace(/^\[\s*/, "").replace(/\s*\]$/, "") : raw;
        let type = "String";
        if (/Schema\.Types\.ObjectId/.test(core)) type = "ObjectId";
        else if (/Schema\.Types\.Mixed/.test(core)) type = "Mixed";
        else {
          const tm = core.match(/(?:^|[{,]\s*)type\s*:\s*([A-Za-z_$][\w$.]*)/) || core.match(/^(String|Number|Date|Boolean)\b/);
          if (tm) type = tm[1].replace(/^mongoose\./, "");
          else if (/^\{/.test(core)) type = "Object";
        }
        const em = core.match(/enum\s*:\s*\[([^\]]*)\]/);
        const dm = core.match(/default\s*:\s*([^,}\]]+)/);
        fields.push({
          name: km[1], type, array: isArr,
          enums: em ? em[1].split(",").map((e) => e.trim().replace(/^["']|["']$/g, "")).filter(Boolean) : null,
          def: dm ? dm[1].trim() : null,
        });
        i = j + 1;
        continue;
      }
    }
    i++;
  }
  return (modalCache[modalFile] = { fields, timestamps });
}

function schemaFields(modalFile) {
  const m = parseModal(modalFile);
  return m ? m.fields.map((f) => f.name) : [];
}

/* A realistic document for this model, used wherever a handler returns a
   Mongoose result rather than an object literal. */
function sampleDoc(modalFile) {
  const m = parseModal(modalFile);
  if (!m) return null;
  const doc = { _id: "<objectId>" };
  m.fields.forEach((f) => {
    let v;
    if (f.enums && f.enums.length) v = f.enums[0];
    else if (f.def && /^["']/.test(f.def)) v = f.def.replace(/^["']|["']$/g, "");
    else if (f.def === "true" || f.def === "false") v = f.def === "true";
    else if (f.def && /^-?\d+$/.test(f.def)) v = Number(f.def);
    else if (f.type === "Number") v = typeof sample(f.name) === "number" ? sample(f.name) : 0;
    else if (f.type === "Boolean") v = false;
    else if (f.type === "Date") v = "2026-12-07T00:00:00.000Z";
    else if (f.type === "ObjectId") v = "<objectId>";
    else if (f.type === "Mixed" || f.type === "Object") v = {};
    else v = sample(f.name);
    doc[f.name] = f.array ? [v] : v;
  });
  if (m.timestamps) { doc.createdAt = "2026-12-07T00:00:00.000Z"; doc.updatedAt = "2026-12-07T00:00:00.000Z"; }
  doc.__v = 0;
  return doc;
}

function modalRequires(ctrlFile) {
  const src = ctrlSrc(ctrlFile);
  if (!src) return {};
  const map = {};
  const re = /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*require\(\s*["']\.\.\/Modal\/([^"']+)["']\s*\)/g;
  let x;
  while ((x = re.exec(src))) map[x[1]] = x[2].replace(/\.js$/, "") + ".js";
  return map;
}

function passThroughFields(ctrlFile, body) {
  if (!body || !/req\.body/.test(body)) return null;
  const models = modalRequires(ctrlFile);
  const re = /([A-Za-z_$][\w$]*)\s*\.\s*(?:create|insertMany|findByIdAndUpdate|findOneAndUpdate|updateOne)\s*\(/g;
  let x;
  while ((x = re.exec(body))) {
    if (models[x[1]]) {
      const f = schemaFields(models[x[1]]);
      if (f.length) return { fields: f, model: models[x[1]] };
    }
  }
  return null;
}

/* ---- response examples, read from the controller's res.json(...) calls ---- */

/* index of the matching close bracket for the opener at i */
function matchEnd(s, i, open, close) {
  let d = 0, q = null;
  for (; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === q && s[i - 1] !== "\\") q = null; continue; }
    if (c === '"' || c === "'" || c === "`") { q = c; continue; }
    if (c === open) d++;
    else if (c === close) { d--; if (d === 0) return i; }
  }
  return -1;
}

const STATUS_TEXT = {
  200: "OK", 201: "Created", 400: "Bad Request", 401: "Unauthorized",
  403: "Forbidden", 404: "Not Found", 409: "Conflict", 422: "Unprocessable Entity",
  429: "Too Many Requests", 500: "Internal Server Error", 502: "Bad Gateway", 503: "Service Unavailable",
};

/* Render a JS object literal as a JSON example. String/boolean/number literals
   are kept verbatim (that is where the real API messages live); anything that is
   an expression becomes a placeholder named after its key. */
function literalToExample(src, depth) {
  depth = depth || 0;
  const out = {};
  const end = matchEnd(src, 0, "{", "}");
  if (end < 0) return out;
  const inner = src.slice(1, end);
  let i = 0;
  while (i < inner.length) {
    const rest = inner.slice(i);
    const km = rest.match(/^[\s,]*(?:["']([^"']+)["']|([A-Za-z_$][\w$]*))\s*:/);
    if (!km) {
      const spread = rest.match(/^[\s,]*\.\.\.\s*([A-Za-z_$][\w$.]*)/);
      if (spread) { out["..." + spread[1]] = "<spread of " + spread[1] + ">"; i += spread[0].length; continue; }
      i++; continue;
    }
    const key = km[1] || km[2];
    let j = i + km[0].length;
    while (/\s/.test(inner[j])) j++;
    let valEnd = j, d = 0, q = null;
    for (; valEnd < inner.length; valEnd++) {
      const c = inner[valEnd];
      if (q) { if (c === q && inner[valEnd - 1] !== "\\") q = null; continue; }
      if (c === '"' || c === "'" || c === "`") { q = c; continue; }
      if (c === "{" || c === "[" || c === "(") d++;
      else if (c === "}" || c === "]" || c === ")") { if (d === 0) break; d--; }
      else if (c === "," && d === 0) break;
    }
    const val = inner.slice(j, valEnd).trim();
    out[key] = valueToExample(key, val, depth);
    i = valEnd + 1;
  }
  return out;
}

function valueToExample(key, val, depth) {
  if (/^(true|false)$/.test(val)) return val === "true";
  if (/^-?\d+(\.\d+)?$/.test(val)) return Number(val);
  if (/^null$/.test(val)) return null;
  const sq = val.match(/^(["'])([\s\S]*)\1$/);
  if (sq) return sq[2];
  // template literal: keep the fixed text, mark the interpolations
  if (/^`[\s\S]*`$/.test(val)) {
    return val.slice(1, -1).replace(/\$\{([^}]*)\}/g, (_, e) => "<" + e.trim() + ">");
  }
  if (val.startsWith("{") && depth < 3) return literalToExample(val, depth + 1);
  if (val.startsWith("[")) {
    const innerObj = val.indexOf("{");
    if (innerObj > -1 && depth < 3) {
      const e = matchEnd(val, innerObj, "{", "}");
      if (e > -1) return [literalToExample(val.slice(innerObj, e + 1), depth + 1)];
    }
    return [];
  }
  if (CTX.resolve) {
    const r = CTX.resolve(val);
    if (r) return r;
  }
  return "<" + key + ">";
}

/* While walking one handler, CTX.resolve turns a bare identifier such as
   `bids` into a realistic document, by finding `const bids = await Bid.find()`
   earlier in that handler and reading Bid's schema. */
const CTX = { resolve: null };

function makeResolver(body, ctrlFile) {
  if (!body) return null;
  const models = modalRequires(ctrlFile);
  return function (val) {
    const id = val.match(/^([A-Za-z_$][\w$]*)$/);
    if (!id) return null;
    const name = id[1];
    const re = new RegExp("(?:const|let|var)\\s+" + name + "\\s*=\\s*(?:await\\s+)?([A-Za-z_$][\\w$]*)\\s*\\.\\s*(find|findOne|findById|findByIdAndUpdate|findOneAndUpdate|create|aggregate)\\b");
    const hit = re.exec(body);
    if (!hit || !models[hit[1]]) return null;
    const doc = sampleDoc(models[hit[1]]);
    if (!doc) return null;
    return hit[2] === "find" || hit[2] === "aggregate" ? [doc] : doc;
  };
}

function extractResponses(body, ctrlFile) {
  if (!body) return [];
  CTX.resolve = makeResolver(body, ctrlFile);
  const found = [];
  const re = /res\s*(?:\.\s*status\(\s*(\d+)\s*\))?\s*\.\s*json\s*\(/g;
  let x;
  while ((x = re.exec(body))) {
    const code = x[1] ? Number(x[1]) : 200;
    const open = body.indexOf("(", x.index + x[0].length - 1);
    const close = matchEnd(body, open, "(", ")");
    if (close < 0) continue;
    const arg = body.slice(open + 1, close).trim();
    if (arg.startsWith("{")) {
      found.push({ code, example: literalToExample(arg) });
    } else {
      // res.json(bids) — a Mongoose result returned directly
      const r = CTX.resolve && CTX.resolve(arg);
      if (r) found.push({ code, example: r });
    }
  }
  // dedupe on code + shape, keep first of each
  const seen = new Set(), out = [];
  found.forEach((f) => {
    const k = f.code + "|" + JSON.stringify(f.example);
    if (seen.has(k)) return;
    seen.add(k);
    out.push(f);
  });
  // success first, then one per distinct error code, max 4
  const ok = out.filter((o) => o.code < 300);
  const err = out.filter((o) => o.code >= 300);
  const errSeen = new Set();
  const errOne = err.filter((e) => (errSeen.has(e.code) ? false : (errSeen.add(e.code), true)));
  return ok.slice(0, 1).concat(errOne).slice(0, 4);
}

/* guess a sample value from a field name */
function sample(f) {
  const l = f.toLowerCase();
  if (/^(id|.*id)$/.test(l) && l !== "aadhaarid") return "<objectId>";
  if (l.includes("email")) return "user@example.com";
  if (l.includes("password")) return "Secret@123";
  if (l.includes("otp")) return "123456";
  if (l.includes("mobile") || l.includes("phone")) return "9999999999";
  if (l.includes("pincode")) return "577116";
  if (l.includes("fcmtoken") || l === "token") return "<fcm-token>";
  if (l.includes("date")) return "2026-12-07";
  if (l.includes("quantity") || l.includes("bags") || l.includes("limit") || l.includes("days") || l.includes("count")) return 10;
  if (l.includes("price") || l.includes("amount") || l.includes("advance")) return 1000;
  if (l.includes("gst")) return "29ABCDE1234F1Z5";
  if (l.includes("pan")) return "ABCDE1234F";
  if (l.includes("aadhaar")) return "123456789012";
  if (l.includes("usertype")) return "coffee_grower";
  if (l.includes("status")) return "pending";
  if (l.includes("name") || l.includes("title")) return "Sample " + f;
  if (l.startsWith("is") || l.startsWith("has") || l.includes("accept") || l.includes("agree")) return true;
  return "";
}

/* ---- 3. parse one route file ---- */
function parseRoute(file) {
  const p = path.join(BE, "Route", file);
  if (!fs.existsSync(p)) return null;
  const src = fs.readFileSync(p, "utf8");

  // controller requires:  const X = require("../Controller/Y")
  const ctrlOf = {};
  let x;
  const cre = /(?:const|let|var)\s+(?:\{\s*([^}]*)\s*\}|([A-Za-z_$][\w$]*))\s*=\s*require\(\s*["']\.\.\/Controller\/([^"']+)["']\s*\)/g;
  while ((x = cre.exec(src))) {
    const cf = x[3].replace(/\.js$/, "") + ".js";
    if (x[2]) ctrlOf[x[2]] = { file: cf, named: false };
    else if (x[1]) x[1].split(",").forEach((n) => {
      const nm = n.split(":").pop().trim();
      if (nm) ctrlOf[nm] = { file: cf, named: true };
    });
  }

  /* Multer handlers are usually bound to a name first:
       const uploadFields = upload.fields([{ name: "aadhaarFront" }, ...]);
       router.post("/registerfarmer", uploadFields, ctrl.register);
     Collect those names, and the file fields each one declares, so the route
     is recognised as multipart and gets the right form keys. Matching only
     the literal word "upload" misses `uploadFields` entirely. */
  const uploaders = {};
  {
    const ure = /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*([A-Za-z_$][\w$]*)\s*\.\s*(single|fields|array|any)\s*\(([\s\S]*?)\)\s*;/g;
    let u;
    while ((u = ure.exec(src))) {
      const [, name, , kind, args] = u;
      let fields = [];
      if (kind === "fields") {
        fields = [...args.matchAll(/name\s*:\s*["']([^"']+)["']/g)].map((m) => m[1]);
      } else if (kind === "single" || kind === "array") {
        const m = args.match(/["']([^"']+)["']/);
        if (m) fields = [m[1]];
      }
      uploaders[name] = fields;
    }
  }

  const routes = [];
  const rre = /router\.(get|post|put|patch|delete)\(\s*(["'])([^"']*)\2\s*,?([\s\S]*?)\)\s*;?[ \t]*(?=\r?\n|$)/g;
  while ((x = rre.exec(src))) {
    const method = x[1].toUpperCase();
    const rpath = x[3];
    const tail = x[4] || "";
    // inline  (upload.single("x"))  or a named handler collected above
    let fileFields = null;
    const inline = tail.match(/[A-Za-z_$][\w$]*\s*\.\s*(single|fields|array|any)\s*\(([\s\S]*?)\)/);
    if (inline) {
      if (inline[1] === "fields") fileFields = [...inline[2].matchAll(/name\s*:\s*["']([^"']+)["']/g)].map((m) => m[1]);
      else { const m = inline[2].match(/["']([^"']+)["']/); fileFields = m ? [m[1]] : []; }
    } else {
      for (const name of Object.keys(uploaders)) {
        if (new RegExp("\\b" + name + "\\b").test(tail)) { fileFields = uploaders[name]; break; }
      }
    }
    const multipart = fileFields !== null;

    // controller fn = last Ident.Ident or bare Ident in the handler list
    let fnName = null, ctrlFile = null;
    const dotted = [...tail.matchAll(/([A-Za-z_$][\w$]*)\s*\.\s*([A-Za-z_$][\w$]*)/g)]
      .filter((d) => ctrlOf[d[1]]);
    if (dotted.length) {
      const last = dotted[dotted.length - 1];
      fnName = last[2];
      ctrlFile = ctrlOf[last[1]].file;
    } else {
      const bare = [...tail.matchAll(/\b([A-Za-z_$][\w$]*)\b/g)].map((b) => b[1]).filter((n) => ctrlOf[n]);
      if (bare.length) { fnName = bare[bare.length - 1]; ctrlFile = ctrlOf[fnName].file; }
    }

    const body = fnName ? fnBody(ctrlSrc(ctrlFile), fnName) : null;
    const isWrite = ["POST", "PUT", "PATCH"].includes(method);
    let fields = isWrite ? bodyFields(body) : [];
    let fromSchema = null;
    if (isWrite && !fields.length) {
      const pt = passThroughFields(ctrlFile, body);
      if (pt) { fields = pt.fields; fromSchema = pt.model; }
    }
    routes.push({
      method, rpath, multipart, fileFields, fnName, ctrlFile, fromSchema, fields,
      query: queryFields(body),
      jsonFields: jsonParsedFields(body),
      responses: extractResponses(body, ctrlFile),
    });
  }
  return routes;
}

/* Three routes in Route/Product.js are written inline rather than in a
   controller, so nothing can be read from Controller/. Fill them in by hand. */
const INLINE = {
  "POST /api/upload-video": {
    multipart: true,
    formFields: [{ key: "productvideofile", type: "file" }],
    note: "Inline handler in Route/Product.js. multer field name is `productvideofile` (upload.single). Upload the video first, then submit the product form with the returned URL.",
    responses: [
      { code: 200, example: { success: true, url: "https://res.cloudinary.com/<cloud_name>/video/upload/v1700000000/indian_coffee/products/<public_id>.mp4" } },
      { code: 400, example: { success: false, message: "No video received" } },
    ],
  },
  "GET /api/image-upload-signature": {
    query: ["folder"],
    note: "Inline handler in Route/Product.js. Returns a signed Cloudinary upload token so the client can upload straight to Cloudinary and bypass nginx. `folder` defaults to indian_coffee/kyc.",
    responses: [
      { code: 200, example: { success: true, signature: "<sha1 signature>", timestamp: 1700000000, cloud_name: "<cloud_name>", api_key: "<api_key>", folder: "indian_coffee/kyc" } },
      { code: 500, example: { success: false, message: "Failed to generate signature" } },
    ],
  },
  "GET /api/video-upload-signature": {
    note: "Inline handler in Route/Product.js. Same as image-upload-signature but the folder is fixed to indian_coffee/products.",
    responses: [
      { code: 200, example: { success: true, signature: "<sha1 signature>", timestamp: 1700000000, cloud_name: "<cloud_name>", api_key: "<api_key>", folder: "indian_coffee/products" } },
      { code: 500, example: { success: false, message: "Failed to generate upload signature" } },
    ],
  },
  "GET /api/aadhaar/callback": {
    note: "Returns an HTML page, not JSON. The Aadhaar provider redirects the user's browser here after verification; the app then polls its own endpoint for the result.",
    responses: [
      { code: 200, lang: "html", raw: "<h2 style=\"font-family:sans-serif;text-align:center;margin-top:80px;color:green;\">✅ Aadhaar Verified! Return to the app to continue.</h2>" },
    ],
  },
};

/* ---- auth wiring ----------------------------------------------------------
   The collection sends `Bearer {{token}}` by default. Two things keep that
   workable:
     1. Public routes (sign-in, OTP, callbacks) are marked noauth, so a stale
        token cannot interfere with signing in.
     2. A collection-level post-response script reads `token` out of any
        response that carries one and stores it. Run a sign-in once and the
        other 190-odd requests are authenticated.
   Mirrors PUBLIC_PATTERNS in middleware/auth.js — keep the two in step. */
const PUBLIC_PATTERNS = [
  /^\/test$/, /login/i, /signup/i, /register/i, /otp/i, /forgot-password/i,
  /^\/api\/aadhaar\//i, /\/callback$/i, /\/verify$/i, /verify-payment/i, /^\/api\/gst\//i,
  /^\/api\/getall(category|subcategory|subsubcategory|weightunits)/i,
  /^\/api\/banner/i, /^\/api\/farmerbanner/i, /^\/api\/settings/i,
  /^\/api\/market-price-time/i, /^\/api\/plan\//i,
];
const isPublicPath = (full) => PUBLIC_PATTERNS.some((re) => re.test(full));

const CAPTURE_TOKEN = {
  listen: "test",
  script: {
    type: "text/javascript",
    exec: [
      "// Saves the bearer token from any sign-in response, so every other",
      "// request in this collection is authenticated. Run a login once.",
      "let body;",
      "try { body = pm.response.json(); } catch (e) { body = null; }",
      "",
      "if (body && body.token) {",
      "    pm.collectionVariables.set('token', body.token);",
      "    const who = (body.data && (body.data.email || body.data.mobileNumber))",
      "        || (body.vendor && body.vendor.email) || 'user';",
      "    console.log('\\u2705 token saved for ' + who);",
      "}",
    ],
  },
};

/* ---- 4. build Postman items ---- */
function joinPath(prefix, rpath) {
  let full = (prefix + (rpath === "/" ? "" : rpath)).replace(/\/{2,}/g, "/");
  if (full.length > 1 && full.endsWith("/")) full = full.slice(0, -1);
  return full;
}

function mkItem(prefix, r, folderName) {
  const full = joinPath(prefix, r.rpath);
  const ov = INLINE[r.method + " " + full];
  if (ov) {
    if (ov.multipart) r.multipart = true;
    if (ov.query) r.query = ov.query;
    r.inlineNote = ov.note;
    r.inlineForm = ov.formFields || null;
    if (ov.responses) r.responses = ov.responses;
  }
  const segs = full.split("/").filter(Boolean);
  const variable = [];
  const pathSegs = segs.map((s) => {
    if (s.startsWith(":")) {
      const key = s.slice(1);
      variable.push({ key, value: "<" + key + ">" });
      return ":" + key;
    }
    return s;
  });

  const url = {
    raw: "{{baseUrl}}/" + pathSegs.join("/"),
    host: ["{{baseUrl}}"],
    path: pathSegs,
  };
  if (variable.length) url.variable = variable;
  if (r.query.length) {
    url.query = r.query.map((q) => ({ key: q, value: "", disabled: true }));
    url.raw += "?" + r.query.map((q) => q + "=").join("&");
  }

  const req = { method: r.method, header: [], url: url };

  // Sign-in and other public routes must not send a stale bearer token.
  if (isPublicPath(full)) req.auth = { type: "noauth" };

  // A field the controller JSON.parse()s must carry real JSON text.
  const jf = r.jsonFields || new Set();
  const valueFor = (f) => {
    if (!jf.has(f)) return sample(f);
    return /s$|Urls$|Images$|Docs$|List$/i.test(f) ? "[]" : "{}";
  };

  if (["POST", "PUT", "PATCH"].includes(r.method)) {
    if (r.multipart) {
      const fd = r.inlineForm
        ? r.inlineForm.map((f) => Object.assign({ src: [] }, f))
        : (r.fields.length ? r.fields : []).map((f) => ({
            key: f, value: String(valueFor(f)), type: "text",
          })).concat(
            (r.fileFields && r.fileFields.length ? r.fileFields : ["file"]).map((f) => ({
              key: f, type: "file", src: [], description: "multer field, from the route definition",
            }))
          );
      req.body = { mode: "formdata", formdata: fd };
    } else {
      const obj = {};
      r.fields.forEach((f) => { obj[f] = valueFor(f); });
      req.header.push({ key: "Content-Type", value: "application/json" });
      req.body = { mode: "raw", raw: JSON.stringify(obj, null, 2), options: { raw: { language: "json" } } };
    }
  }

  let src = r.inlineNote
    ? r.inlineNote
    : (r.ctrlFile && r.fnName
        ? "Controller/" + r.ctrlFile + " \u2192 exports." + r.fnName
        : "Handler defined inline in the route file.");
  if (r.fromSchema) {
    src += "\n\nThis handler passes req.body straight into Mongoose, so the fields below " +
      "are the top-level keys of Modal/" + r.fromSchema + ", not an explicit allow-list.";
  }
  const name = (r.fnName || r.method.toLowerCase()) + "  \u00b7  " + r.method + " " + full;

  const examples = (r.responses || []).map((resp) => ({
    name: resp.code + " " + (STATUS_TEXT[resp.code] || "Response"),
    originalRequest: JSON.parse(JSON.stringify(req)),
    status: STATUS_TEXT[resp.code] || "Response",
    code: resp.code,
    _postman_previewlanguage: resp.lang || "json",
    header: [{ key: "Content-Type", value: resp.lang === "html" ? "text/html; charset=utf-8" : "application/json" }],
    cookie: [],
    body: resp.raw !== undefined ? resp.raw : JSON.stringify(resp.example, null, 2),
  }));

  return {
    name,
    request: Object.assign(req, { description: "Source: " + src + (r.multipart ? "\n\nmultipart/form-data (multer upload)." : "") }),
    response: examples,
  };
}

/* ---- 5. assemble ---- */
const folders = [];
let total = 0, unresolved = 0;
const seen = new Set();

mounts.forEach(({ prefix, file }) => {
  const routes = parseRoute(file);
  if (!routes) { console.warn("missing Route/" + file); return; }
  const items = [];
  routes.forEach((r) => {
    const key = r.method + " " + joinPath(prefix, r.rpath);
    if (seen.has(key)) return;
    seen.add(key);
    if (!r.fnName) unresolved++;
    items.push(mkItem(prefix, r, file));
    total++;
  });
  if (!items.length) return;
  items.sort((a, b) => a.request.url.raw.localeCompare(b.request.url.raw));
  folders.push({
    name: file.replace(/\.js$/, "") + "   (" + prefix + ")",
    description: "Routes from Route/" + file + ", mounted at " + prefix + " in index.js.",
    item: items,
  });
});

folders.sort((a, b) => a.name.localeCompare(b.name));

/* health check folder */
folders.unshift({
  name: "_health",
  item: [{
    name: "test  \u00b7  GET /test",
    request: { method: "GET", header: [], url: { raw: "{{baseUrl}}/test", host: ["{{baseUrl}}"], path: ["test"] }, description: "Health check, defined inline in index.js. Use it to confirm the server is up and baseUrl is right." },
    response: [{
      name: "200 OK",
      originalRequest: { method: "GET", header: [], url: { raw: "{{baseUrl}}/test", host: ["{{baseUrl}}"], path: ["test"] } },
      status: "OK", code: 200, _postman_previewlanguage: "json",
      header: [{ key: "Content-Type", value: "application/json" }], cookie: [],
      body: JSON.stringify({ message: "Welcome to Suman Back end" }, null, 2),
    }],
  }],
});

const collection = {
  info: {
    _postman_id: "a7f3c1e0-5b2d-4a81-9c6e-0d4f8b2a1c33",
    name: "IndianCoffeeMart API",
    description:
      "Complete REST surface of indiancoffeemart-backend, generated by parsing index.js and every mounted file in Route/.\n\n" +
      "## Before you start\n" +
      "Set the `baseUrl` variable. Production is `https://api.indiancoffeemart.com`; a local backend is normally `http://localhost:8000`.\n\n" +
      "## Authentication\n" +
      "The collection sends `Authorization: Bearer {{token}}` on every request except the public ones " +
      "(sign-in, OTP, callbacks, catalogue), which are marked **No Auth**.\n\n" +
      "**To get started: run any sign-in request once.** A collection-level script reads the `token` out of the " +
      "response and stores it, so the other 190-odd requests are authenticated from then on. " +
      "Check the Postman Console for `token saved for ...`.\n\n" +
      "The backend accepts the token but does **not yet require it**: `AUTH_ENFORCE` is off in `.env` so that app " +
      "versions already on people's phones keep working. Until that flag is flipped, a request still succeeds " +
      "without a token — so confirm the header is going out by looking at the request's Headers tab, not by " +
      "whether the call succeeds.\n\n" +
      "## About the bodies\n" +
      "Request bodies were derived from each controller's `req.body` destructuring, so the field *names* are accurate but the *values* are placeholders. " +
      "Required-vs-optional is not encoded \u2014 check the controller named in each request's description.\n\n" +
      "Endpoints marked multipart/form-data go through multer; the file field name is a guess and should be confirmed against the route.\n\n" +
      "## Dead endpoints\n" +
      "`/api/payments/apple/*` is still mounted but Apple IAP was removed. Razorpay is the only live payment path.\n\n" +
      "Folders are named after their Route/ file and the prefix it is mounted at.",
    schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
  },
  auth: {
    type: "bearer",
    bearer: [{ key: "token", value: "{{token}}", type: "string" }],
  },
  event: [CAPTURE_TOKEN],
  item: folders,
  variable: [
    { key: "baseUrl", value: "https://api.indiancoffeemart.com", type: "string" },
    { key: "token", value: "", type: "string" },
    { key: "farmerId", value: "", type: "string" },
    { key: "traderId", value: "", type: "string" },
    { key: "productId", value: "", type: "string" },
    { key: "bidId", value: "", type: "string" },
  ],
};

const outDir = __dirname;
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "IndianCoffeeMart.postman_collection.json"), JSON.stringify(collection, null, 2));

/* environments */
const env = (name, url) => ({
  id: "env-" + name.toLowerCase(),
  name: "IndianCoffeeMart \u2014 " + name,
  values: [{ key: "baseUrl", value: url, type: "default", enabled: true },
           { key: "farmerId", value: "", type: "default", enabled: true },
           { key: "traderId", value: "", type: "default", enabled: true },
           { key: "productId", value: "", type: "default", enabled: true },
           { key: "bidId", value: "", type: "default", enabled: true }],
  _postman_variable_scope: "environment",
});
/* Read the local port out of .env rather than assuming 8000 — this project
   runs on 8080, and a wrong port here just looks like "the server is down". */
let localPort = "8000";
try {
  const envFile = fs.readFileSync(path.join(BE, ".env"), "utf8");
  const m = envFile.match(/^PORT\s*=\s*(\d+)/m);
  if (m) localPort = m[1];
} catch (e) {}

fs.writeFileSync(path.join(outDir, "IndianCoffeeMart-production.postman_environment.json"), JSON.stringify(env("Production", "https://api.indiancoffeemart.com"), null, 2));
fs.writeFileSync(path.join(outDir, "IndianCoffeeMart-local.postman_environment.json"), JSON.stringify(env("Local", "http://localhost:" + localPort), null, 2));
console.log("local baseUrl : http://localhost:" + localPort + "  (from .env PORT)");

console.log("mounts parsed : " + mounts.length);
console.log("folders       : " + folders.length);
console.log("requests      : " + (total + 1));
console.log("unresolved fn : " + unresolved);
console.log("\nper folder:");
folders.forEach((f) => console.log("  " + String(f.item.length).padStart(3) + "  " + f.name));
