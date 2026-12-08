/**
 * Builds a complete, shareable schema reference page: every collection,
 * every field, with types, constraints, enums and references.
 *
 * Sources:
 *   tools/models.json          — parsed from Modal/*.js  (extract-schemas.js)
 *   tools/live-db-report.json  — read from the cluster   (inspect-live-db.js)
 *
 * Output: tools/schema-page/index.html
 */
const fs = require("fs");
const path = require("path");

const models = require(path.join(__dirname, "models.json"));
let live = null;
try { live = require(path.join(__dirname, "live-db-report.json")); } catch (e) {}
const liveBy = {};
if (live) live.collections.forEach((c) => (liveBy[c.name] = c));
const unusedBy = {};
if (live) live.findings.filter((f) => f.type === "unused_fields").forEach((f) => (unusedBy[f.collection] = new Set(f.fields)));
const driftBy = {};
if (live && live.enums) live.enums.drift.forEach((d) => (driftBy[d.collection + "." + d.field] = d));

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const ORDER = [
  "Farmer", "Trader", "Vendor", "admin",
  "Product", "Bid", "requirement", "Favorite",
  "Plan", "FarmerSubscription", "TraderSubscription", "Coupon", "Payment",
  "DailyMarketPrice", "DailyMarketCategory", "MarketPriceTime", "Bidtime",
  "Category", "Subcategory", "SubSubcategory", "WeightUnit",
  "Otp", "EmailOtp", "InAppNotification", "Banner", "farmerBanner",
  "DeleteUser", "AccountDeletionRequest",
];
const GROUPS = [
  ["Accounts", ["Farmer", "Trader", "Vendor", "admin"]],
  ["Marketplace", ["Product", "Bid", "requirement", "Favorite"]],
  ["Monetisation", ["Plan", "FarmerSubscription", "TraderSubscription", "Coupon", "Payment"]],
  ["Market prices and windows", ["DailyMarketPrice", "DailyMarketCategory", "MarketPriceTime", "Bidtime"]],
  ["Catalogue", ["Category", "Subcategory", "SubSubcategory", "WeightUnit"]],
  ["Auth, messaging and supporting", ["Otp", "EmailOtp", "InAppNotification", "Banner", "farmerBanner", "DeleteUser", "AccountDeletionRequest"]],
];
const PURPOSE = {
  Farmer: "Seller account", Trader: "Buyer account", Vendor: "Admin-panel operator", admin: "Admin login",
  Product: "A coffee lot offered for sale", Bid: "A buyer's offer on a lot", requirement: "Buyer “wanted” post",
  Favorite: "Saved lot", Plan: "Subscription plan definition", FarmerSubscription: "A seller's purchased plan",
  TraderSubscription: "A buyer's purchased plan", Coupon: "Discount code", Payment: "Razorpay payment record",
  DailyMarketPrice: "Published daily rate", DailyMarketCategory: "Grouping for daily rates",
  MarketPriceTime: "When daily rates may be entered", Bidtime: "Daily bidding window",
  Category: "Catalogue level 1", Subcategory: "Catalogue level 2", SubSubcategory: "Catalogue level 3",
  WeightUnit: "Unit of measure", Otp: "Mobile OTP", EmailOtp: "Email OTP",
  InAppNotification: "In-app notification", Banner: "Buyer-app promo banner", farmerBanner: "Seller-app promo banner",
  DeleteUser: "Legacy deletion record", AccountDeletionRequest: "Account deletion request",
};

const byName = {};
models.forEach((m) => (byName[m.modelName] = m));

function fieldRow(m, f) {
  const marks = [];
  if (f.required) marks.push('<span class="m req">required</span>');
  if (f.unique) marks.push('<span class="m uniq">unique</span>');
  if (f.index) marks.push('<span class="m idx">indexed</span>');
  if (f.ref) marks.push('<span class="m fk">&rarr; ' + esc(f.ref) + "</span>");
  const unused = unusedBy[m.collection] && unusedBy[m.collection].has(f.name);
  if (unused) marks.push('<span class="m dead">never written</span>');

  const drift = driftBy[m.collection + "." + f.name];
  let enumCell = "—";
  if (f.enums) {
    enumCell = f.enums.map((e) => "<code>" + esc(e) + "</code>").join(" ");
    if (drift) {
      enumCell += '<br><span class="m drift">in the data but not allowed: ' +
        drift.invalid.map((i) => "<code>" + esc(i.value) + "</code> &times;" + i.docs).join(", ") + "</span>";
    }
  }
  const def = f.def !== null && f.def !== undefined ? "<code>" + esc(String(f.def).replace(/^["']|["']$/g, "")) + "</code>" : "—";

  return "<tr" + (unused ? ' class="dead-row"' : "") + ">" +
    "<td><code>" + esc(f.name) + "</code></td>" +
    "<td class=\"ty\">" + esc(f.type) + "</td>" +
    "<td>" + (marks.join(" ") || "—") + "</td>" +
    "<td>" + enumCell + "</td>" +
    "<td>" + def + "</td>" +
    "</tr>";
}

function collectionBlock(m) {
  const l = liveBy[m.collection];
  const idx = l ? l.indexes.filter((i) => i.name !== "_id_") : [];
  const unusedCount = unusedBy[m.collection] ? unusedBy[m.collection].size : 0;

  let out = '<section class="coll" id="' + m.collection + '">';
  out += '<h3><code>' + m.collection + '</code></h3>';
  out += '<p class="sub">' + (PURPOSE[m.modelName] || "") +
    ' &middot; model <code>' + esc(m.modelName) + '</code> in <code>Modal/' + esc(m.file) + '</code></p>';

  out += '<div class="chips">';
  out += '<span class="chip">' + m.fields.length + " fields</span>";
  if (l) out += '<span class="chip">' + l.count + " document" + (l.count === 1 ? "" : "s") + "</span>";
  out += '<span class="chip">' + (m.timestamps ? "timestamps" : "<b>no timestamps</b>") + "</span>";
  if (l) out += '<span class="chip">' + (idx.length ? idx.length + " index" + (idx.length === 1 ? "" : "es") : "<b>_id only</b>") + "</span>";
  if (unusedCount) out += '<span class="chip warnchip">' + unusedCount + " never written</span>";
  out += "</div>";

  out += '<div class="tablewrap"><table><thead><tr><th>Field</th><th>Type</th><th>Constraints</th><th>Allowed values</th><th>Default</th></tr></thead><tbody>';
  out += '<tr><td><code>_id</code></td><td class="ty">ObjectId</td><td><span class="m req">primary key</span></td><td>—</td><td>auto</td></tr>';
  m.fields.forEach((f) => (out += fieldRow(m, f)));
  if (m.timestamps) {
    out += '<tr><td><code>createdAt</code></td><td class="ty">Date</td><td><span class="m auto">added by Mongoose</span></td><td>—</td><td>auto</td></tr>';
    out += '<tr><td><code>updatedAt</code></td><td class="ty">Date</td><td><span class="m auto">added by Mongoose</span></td><td>—</td><td>auto</td></tr>';
  }
  out += "</tbody></table></div>";

  if (idx.length) {
    out += '<p class="idxline"><b>Indexes:</b> ' + idx.map((i) => {
      const props = [];
      if (i.unique) props.push("unique");
      if (i.ttl !== undefined && i.ttl !== null) props.push("TTL " + i.ttl + "s");
      return "<code>" + esc(JSON.stringify(i.key)) + "</code>" + (props.length ? " (" + props.join(", ") + ")" : "");
    }).join(" &middot; ") + "</p>";
  }
  out += "</section>";
  return out;
}

/* ---- assemble ---- */
const totalFields = models.reduce((a, m) => a + m.fields.length, 0);
const totalDocs = live ? live.collections.reduce((a, c) => a + c.count, 0) : 0;

let nav = "";
let body = "";
GROUPS.forEach(([title, names]) => {
  const ms = names.map((n) => byName[n]).filter(Boolean);
  if (!ms.length) return;
  nav += '<div class="navgroup"><h4>' + title + "</h4><ul>";
  ms.forEach((m) => {
    const l = liveBy[m.collection];
    nav += '<li><a href="#' + m.collection + '"><code>' + m.collection + "</code>" +
      '<span>' + m.fields.length + " f" + (l ? " · " + l.count + " d" : "") + "</span></a></li>";
  });
  nav += "</ul></div>";
  body += '<h2 class="grouph">' + title + "</h2>";
  ms.forEach((m) => (body += collectionBlock(m)));
});

const leftovers = models.filter((m) => !GROUPS.some(([, n]) => n.includes(m.modelName)));
if (leftovers.length) {
  body += '<h2 class="grouph">Other</h2>';
  leftovers.forEach((m) => (body += collectionBlock(m)));
}

const notInCode = live ? live.collections.filter((c) => !c.inCode) : [];

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>IndianCoffeeMart Models</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Archivo:wght@500;600;700&family=Source+Sans+3:wght@400;600&family=IBM+Plex+Mono:wght@400;500&display=swap" rel="stylesheet">
<style>
/* Complete field reference. Index on the left, one block per collection. */
:root{
  --bg:#f6f8f7; --surface:#ffffff; --ink:#141d1b; --muted:#5c6c67; --border:#dce3e0;
  --accent:#0e6b5c; --accent-soft:#e4f1ee;
  --warn:#8a5410; --warn-soft:#fbf0de;
  --danger:#9c2b2b; --danger-soft:#fbe8e6;
  --font-display:"Archivo","Helvetica Neue",Arial,sans-serif;
  --font-body:"Source Sans 3","Helvetica Neue",Arial,sans-serif;
  --font-mono:"IBM Plex Mono",ui-monospace,Menlo,Consolas,monospace;
  color-scheme:light;
}
@media (prefers-color-scheme:dark){
  :root:not([data-theme="light"]){
    --bg:#0f1514; --surface:#161e1c; --ink:#e7ecea; --muted:#9babA6; --border:#28332f;
    --accent:#4fc6ac; --accent-soft:#12302a; --warn:#e3a85c; --warn-soft:#2d2415;
    --danger:#e98a82; --danger-soft:#30191a; color-scheme:dark;
  }
}
:root[data-theme="dark"]{
  --bg:#0f1514; --surface:#161e1c; --ink:#e7ecea; --muted:#9babA6; --border:#28332f;
  --accent:#4fc6ac; --accent-soft:#12302a; --warn:#e3a85c; --warn-soft:#2d2415;
  --danger:#e98a82; --danger-soft:#30191a; color-scheme:dark;
}
*{box-sizing:border-box}
html,body{margin:0}
body{background:var(--bg);color:var(--ink);font-family:var(--font-body);font-size:16px;line-height:1.55;-webkit-font-smoothing:antialiased}
.wrap{max-width:1240px;margin:0 auto;padding:0 24px 96px}
code{font-family:var(--font-mono);font-size:.86em;background:var(--accent-soft);color:var(--ink);padding:.1em .34em;border-radius:3px}
h1,h2,h3,h4{font-family:var(--font-display);margin:0;text-wrap:balance}
h1{font-size:clamp(1.8rem,4vw,2.6rem);font-weight:700;letter-spacing:-.02em;line-height:1.1}
header.page{padding:52px 0 26px;border-bottom:1px solid var(--border)}
.eyebrow{font-family:var(--font-mono);font-size:.72rem;letter-spacing:.14em;text-transform:uppercase;color:var(--accent);margin:0 0 12px}
.lede{font-size:1.1rem;color:var(--muted);max-width:62ch;margin:14px 0 0}
.meta{display:flex;flex-wrap:wrap;gap:8px 26px;font-family:var(--font-mono);font-size:.75rem;color:var(--muted);margin:22px 0 0}
.layout{display:grid;grid-template-columns:230px minmax(0,1fr);gap:40px;margin-top:34px;align-items:start}
nav.idx{position:sticky;top:20px;max-height:calc(100vh - 40px);overflow-y:auto;font-size:.84rem}
.navgroup{margin-bottom:18px}
.navgroup h4{font-size:.68rem;letter-spacing:.12em;text-transform:uppercase;color:var(--muted);font-weight:600;margin:0 0 7px}
.navgroup ul{list-style:none;margin:0;padding:0}
.navgroup li{margin:0}
.navgroup a{display:flex;justify-content:space-between;gap:8px;align-items:baseline;text-decoration:none;color:var(--ink);padding:3px 7px;border-radius:5px}
.navgroup a:hover{background:var(--accent-soft)}
.navgroup a code{background:none;padding:0;font-size:.82rem}
.navgroup a span{font-family:var(--font-mono);font-size:.68rem;color:var(--muted);white-space:nowrap}
.grouph{font-size:1.5rem;font-weight:600;letter-spacing:-.01em;margin:46px 0 4px;padding-bottom:8px;border-bottom:2px solid var(--accent)}
.grouph:first-child{margin-top:0}
section.coll{margin:34px 0 0;scroll-margin-top:20px}
section.coll h3{font-family:var(--font-mono);font-size:1.12rem;font-weight:500;letter-spacing:-.01em}
section.coll h3 code{background:none;padding:0;font-size:1em;color:var(--accent)}
.sub{color:var(--muted);font-size:.9rem;margin:3px 0 0}
.chips{display:flex;flex-wrap:wrap;gap:7px;margin:11px 0 0}
.chip{font-family:var(--font-mono);font-size:.7rem;background:var(--surface);border:1px solid var(--border);border-radius:20px;padding:2px 10px;color:var(--muted)}
.chip b{color:var(--warn);font-weight:500}
.warnchip{background:var(--warn-soft);border-color:var(--warn);color:var(--warn)}
.tablewrap{overflow-x:auto;margin:12px 0 0;border:1px solid var(--border);border-radius:9px;background:var(--surface)}
table{border-collapse:collapse;width:100%;min-width:680px;font-size:.86rem}
th,td{text-align:left;padding:7px 13px;border-bottom:1px solid var(--border);vertical-align:top}
th{font-family:var(--font-display);font-weight:600;font-size:.7rem;letter-spacing:.05em;text-transform:uppercase;color:var(--muted);background:var(--bg)}
tbody tr:last-child td{border-bottom:none}
td code{background:transparent;padding:0}
td.ty{font-family:var(--font-mono);font-size:.78rem;color:var(--muted);white-space:nowrap}
tr.dead-row td{opacity:.62}
.m{font-family:var(--font-mono);font-size:.67rem;border-radius:4px;padding:1px 6px;white-space:nowrap;display:inline-block;margin:1px 0}
.m.req{background:var(--accent-soft);color:var(--accent)}
.m.uniq{background:var(--accent);color:var(--surface)}
.m.idx{background:var(--accent-soft);color:var(--accent)}
.m.fk{background:var(--accent-soft);color:var(--accent)}
.m.auto{background:var(--bg);color:var(--muted);border:1px solid var(--border)}
.m.dead{background:var(--warn-soft);color:var(--warn)}
.m.drift{background:var(--danger-soft);color:var(--danger);white-space:normal;line-height:1.5;margin-top:4px}
.idxline{font-size:.82rem;color:var(--muted);margin:9px 0 0}
.idxline code{font-size:.78rem}
.callout{border:1px solid var(--border);border-left:3px solid var(--accent);background:var(--surface);border-radius:0 9px 9px 0;padding:15px 19px;margin:22px 0;max-width:72ch}
.callout.warn{border-left-color:var(--warn);background:var(--warn-soft)}
.callout p{margin:7px 0}
.callout p:first-child{margin-top:0}
.callout p:last-child{margin-bottom:0}
.ctag{font-family:var(--font-mono);font-size:.68rem;letter-spacing:.12em;text-transform:uppercase;display:block;margin-bottom:6px;color:var(--accent)}
.callout.warn .ctag{color:var(--warn)}
.legend{display:flex;flex-wrap:wrap;gap:9px 16px;margin:18px 0 0;font-size:.82rem;color:var(--muted);align-items:center}
footer{margin-top:64px;padding-top:22px;border-top:1px solid var(--border);font-size:.88rem;color:var(--muted);max-width:72ch}
@media (max-width:900px){
  .layout{grid-template-columns:1fr;gap:20px}
  nav.idx{position:static;max-height:none;border-bottom:1px solid var(--border);padding-bottom:14px}
  .navgroup ul{display:flex;flex-wrap:wrap;gap:4px}
  .navgroup a{border:1px solid var(--border);border-radius:20px;padding:2px 9px}
}
@media (max-width:560px){.wrap{padding:0 16px 72px}}

/* Printing and PDF export. Forces the light palette — a dark PDF is unreadable
   on paper and wastes toner — drops the sticky index, and keeps each
   collection's table from being split across a page break. */
@media print{
  :root,:root[data-theme="dark"],:root:not([data-theme="light"]){
    --bg:#ffffff; --surface:#ffffff; --ink:#111111; --muted:#555555; --border:#cccccc;
    --accent:#0b5349; --accent-soft:#eef5f3;
    --warn:#7a4a0d; --warn-soft:#fdf5e6;
    --danger:#8c2626; --danger-soft:#fbeceb;
    color-scheme:light;
  }
  @page{margin:14mm 12mm}
  body{background:#fff;font-size:9.5pt;line-height:1.4}
  .wrap{max-width:none;padding:0}
  nav.idx{display:none}
  .layout{display:block;margin-top:18px}
  header.page{padding:0 0 14px}
  h1{font-size:22pt}
  .lede{font-size:11pt}
  .legend{font-size:8pt}
  .grouph{font-size:14pt;margin:20px 0 4px;break-after:avoid;page-break-after:avoid}
  section.coll{margin:16px 0 0;break-inside:avoid;page-break-inside:avoid}
  section.coll h3{font-size:12pt;break-after:avoid;page-break-after:avoid}
  .tablewrap{overflow:visible;break-inside:avoid;page-break-inside:avoid}
  table{min-width:0;font-size:8pt}
  th,td{padding:3px 7px}
  thead{display:table-header-group}
  tr{break-inside:avoid;page-break-inside:avoid}
  .m{font-size:7pt;padding:0 4px}
  .chip{font-size:7pt;padding:1px 7px}
  .callout{break-inside:avoid;page-break-inside:avoid}
  a{text-decoration:none;color:inherit}
  footer{margin-top:24px;font-size:8pt}
  /* farmers and products are too tall to keep whole; let them flow */
  #farmers,#traders,#products{break-inside:auto;page-break-inside:auto}
}
</style>
</head>
<body>
<div class="wrap">

<header class="page">
  <p class="eyebrow">Complete model reference</p>
  <h1>IndianCoffeeMart</h1>
  <p class="lede">Every collection and every field in the database: types, constraints, allowed values, defaults, references and indexes. Nothing summarised away.</p>
  <div class="meta">
    <span>${models.length} models &middot; ${totalFields} fields${live ? " &middot; " + totalDocs + " documents" : ""}</span>
    <span>MongoDB &middot; Mongoose 9</span>
    <span>Read from <code>Modal/*.js</code>${live ? " and the live cluster" : ""} &middot; 7 Dec 2026</span>
  </div>
  <div class="legend">
    <span><span class="m req">required</span> set on the field</span>
    <span><span class="m uniq">unique</span> unique index</span>
    <span><span class="m fk">&rarr; Model</span> declared <code>ref</code></span>
    <span><span class="m dead">never written</span> no document has ever held a value</span>
    <span><span class="m drift">drift</span> live data outside the enum</span>
  </div>
</header>

<div class="layout">
<nav class="idx">${nav}</nav>
<main>
${notInCode.length ? `<div class="callout warn">
  <span class="ctag">One collection has no model</span>
  <p><code>${notInCode.map((c) => c.name).join("</code>, <code>")}</code> exists in the database${notInCode[0] ? " with " + notInCode[0].count + " document" + (notInCode[0].count === 1 ? "" : "s") : ""}, but no file in <code>Modal/</code> defines it, so it is not documented below.</p>
  <p><code>settings</code> carries the same two fields as <code>bidtimes</code>. The model was renamed to <code>Bidtime</code>, Mongoose started writing to <code>bidtimes</code>, and the old collection stayed behind. <b>The application reads <code>bidtimes</code>.</b></p>
</div>` : ""}
${body}
</main>
</div>

<footer>
<p>Field names, types, constraints, enums and defaults are parsed from the Mongoose schemas in <code>Modal/</code>. Document counts, indexes, never-written fields and enum drift are read from the live Atlas cluster.</p>
<p>Regenerate with <code>node tools/extract-schemas.js</code>, <code>node tools/inspect-live-db.js</code>, then <code>node tools/generate-schema-page.js</code>. All three are read-only against the database.</p>
</footer>

</div>
</body>
</html>
`;

const outDir = path.join(__dirname, "schema-page");
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "index.html"), html);
console.log("wrote tools/schema-page/index.html");
console.log("models: " + models.length + "   fields: " + totalFields + (live ? "   documents: " + totalDocs : ""));
console.log("size: " + (html.length / 1024).toFixed(0) + " KB");
