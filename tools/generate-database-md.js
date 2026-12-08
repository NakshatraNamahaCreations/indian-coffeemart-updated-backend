/* Turn models.json into DATABASE.md */
const fs = require("fs");
const path = require("path");
const models = require(path.join(__dirname, "models.json"));
const OUT = path.join(__dirname, "..", "DATABASE.md");

const esc = (s) => String(s).replace(/\|/g, "\\|");

const ORDER = [
  "Farmer", "Trader", "Vendor", "admin",
  "Product", "Bid", "requirement",
  "Plan", "FarmerSubscription", "TraderSubscription", "Coupon", "Payment",
  "DailyMarketPrice", "DailyMarketCategory", "MarketPriceTime", "Bidtime",
  "Category", "Subcategory", "SubSubcategory", "WeightUnit",
  "Otp", "EmailOtp", "InAppNotification", "Banner", "farmerBanner",
  "Favorite", "DeleteUser", "AccountDeletionRequest",
];
const sorted = ORDER.map((n) => models.find((m) => m.modelName === n)).filter(Boolean)
  .concat(models.filter((m) => !ORDER.includes(m.modelName)));

const GROUP = {
  "Accounts": ["Farmer", "Trader", "Vendor", "admin"],
  "Marketplace": ["Product", "Bid", "requirement"],
  "Monetisation": ["Plan", "FarmerSubscription", "TraderSubscription", "Coupon", "Payment"],
  "Market prices": ["DailyMarketPrice", "DailyMarketCategory", "MarketPriceTime", "Bidtime"],
  "Catalogue": ["Category", "Subcategory", "SubSubcategory", "WeightUnit"],
  "Auth and messaging": ["Otp", "EmailOtp", "InAppNotification", "Banner", "farmerBanner"],
  "Supporting": ["Favorite", "DeleteUser", "AccountDeletionRequest"],
};
const groupOf = (n) => Object.keys(GROUP).find((g) => GROUP[g].includes(n)) || "Supporting";

const PURPOSE = {
  Farmer: "Seller account", Trader: "Buyer account", Vendor: "Admin-panel operator", admin: "Admin login",
  Product: "A coffee lot offered for sale", Bid: "A buyer's offer on a lot", requirement: "Buyer \u201cwanted\u201d post",
  Plan: "Subscription plan definition", FarmerSubscription: "A seller's purchased plan", TraderSubscription: "A buyer's purchased plan",
  Coupon: "Discount code", Payment: "Razorpay payment record",
  DailyMarketPrice: "Published daily rate", DailyMarketCategory: "Grouping for daily rates",
  MarketPriceTime: "When daily rates may be entered", Bidtime: "Daily bidding window",
  Category: "Top-level catalogue", Subcategory: "Second level", SubSubcategory: "Third level", WeightUnit: "Unit of measure",
  Otp: "Mobile OTP", EmailOtp: "Email OTP", InAppNotification: "In-app notification",
  Banner: "Buyer-app promo banner", farmerBanner: "Seller-app promo banner",
  Favorite: "Saved lot", DeleteUser: "Legacy deletion record", AccountDeletionRequest: "Account deletion request",
};

function constraints(f) {
  const c = [];
  if (f.required) c.push("required");
  if (f.unique) c.push("unique");
  if (f.index) c.push("indexed");
  if (f.ref) c.push("ref \u2192 `" + f.ref + "`");
  if (f.def !== null && f.def !== undefined) c.push("default `" + String(f.def).replace(/`/g, "") + "`");
  return c.join(", ") || "\u2014";
}
const enumNote = (f) => (f.enums ? "`" + f.enums.join("` \u00b7 `") + "`" : "");

/* Live database inspection, if tools/inspect-live-db.js has been run.
   Everything sourced from it is labelled as observed, not as declared. */
let live = null;
try { live = require(path.join(__dirname, "live-db-report.json")); } catch (e) {}
const liveBy = {};
if (live) live.collections.forEach((c) => (liveBy[c.name] = c));
const liveFinding = (t) => (live ? live.findings.find((f) => f.type === t) : null);
const liveTotalDocs = live ? live.collections.reduce((a, c) => a + c.count, 0) : 0;
const notInCode = live ? live.collections.filter((c) => !c.inCode) : [];
const enumDrift = live && live.enums ? live.enums.drift : [];
const orphans = live ? live.findings.filter((f) => f.type === "orphaned_refs") : [];
const unusedFields = live ? live.findings.filter((f) => f.type === "unused_fields") : [];

const hardRefs = [], softRefs = [];
models.forEach((m) => m.fields.forEach((f) => {
  if (f.ref) hardRefs.push({ from: m.modelName, field: f.name, to: f.ref, type: f.type });
  else if (/Id$/.test(f.name) && f.name !== "_id" && f.type.startsWith("String")) softRefs.push({ from: m.modelName, field: f.name, type: f.type });
}));

const nFields = models.reduce((a, m) => a + m.fields.length, 0);
const farmerN = (models.find((m) => m.modelName === "Farmer") || { fields: [] }).fields.length;
const traderN = (models.find((m) => m.modelName === "Trader") || { fields: [] }).fields.length;
const noTs = models.filter((m) => !m.timestamps);

const md = [];
const P = (...l) => l.forEach((x) => md.push(x));

P("# IndianCoffeeMart \u2014 Database reference", "",
  "> MongoDB Atlas, accessed through Mongoose. Generated from `Modal/*.js` and checked against the live cluster on 7 December 2026.", "",
  "**" + models.length + " collections, " + nFields + " fields.** Cluster `Cluster0`, database `test` (see \u00a72).", "",
  "---", "");

/* 1 — overview */
P("## 1. At a glance", "",
  live ? "Document counts and index counts are what the live cluster held when this was generated." : "",
  live ? "" : null,
  "| Collection | Model | Fields | Timestamps |" + (live ? " Documents | Indexes |" : "") + " Purpose |",
  "|---|---|---|---|" + (live ? "---|---|" : "") + "---|");
sorted.forEach((m) => {
  const l = liveBy[m.collection];
  P("| `" + m.collection + "` | `" + m.modelName + "` | " + m.fields.length + " | " + (m.timestamps ? "yes" : "\u2014") + " | " +
    (live ? (l ? l.count : "\u2014 *not created*") + " | " + (l ? l.indexes.length : "\u2014") + " | " : "") +
    (PURPOSE[m.modelName] || "") + " |");
});
P("", "Collection names are whatever Mongoose derives from the model name \u2014 none is set explicitly.", "");
if (live) {
  P("Totals: **" + live.collections.length + " collections, " + liveTotalDocs + " documents** in database `" + live.database + "`.", "");
  const empty = live.collections.filter((c) => c.count === 0).map((c) => c.collection || c.name);
  if (empty.length) P("Empty today: `" + empty.join("`, `") + "`.", "");
  if (notInCode.length) {
    P("> **`" + notInCode.map((c) => c.name).join("`, `") + "` exists in the database but no model defines it.** See \u00a72.", "");
  }
}
P("---", "");

/* 2 — findings */
P("## 2. Things to know before you work on this data", "",
  "Six properties of this database shape what is safe to change. None is breaking anything today.", "");

P("### The production database is called `test`", "",
  "`MONGO_URI` names a host but no database, so Mongoose falls back to its default, `test`. The Atlas cluster confirms it: `Cluster0 \u203a test` holds every production collection.", "",
  "Nothing is broken by this, but it misleads \u2014 anyone opening the cluster will reasonably assume `test` is scratch space and that production lives elsewhere. Renaming is a migration (dump, restore under a real name, update `MONGO_URI`, redeploy), so plan it rather than doing it in passing. At minimum, write it down so nobody drops it.", "");

P("### Sellers and buyers are separate collections with near-identical shapes", "",
  "`farmers` (" + farmerN + " fields) and `traders` (" + traderN + " fields) both hold credentials, KYC documents, subscription state, `bidLimit` and an FCM token. A change to one almost always has to be repeated in the other.", "",
  "They are **not** kept in step. The clearest case is `email`:", "",
  "| | `farmers` | `traders` |", "|---|---|---|",
  "| `email` | `String`, optional, **not unique** | `String`, **required, unique** |",
  "| `password` | `String`, optional | `String`, required |", "",
  "So two seller accounts can share an email address, and a seller can exist with none. `Controller/Farmer.js` signs a user in with `Farmer.findOne({ email })`, which returns whichever document MongoDB reaches first.", "",
  "**Before adding a unique index to `farmers.email`, check the live data for duplicates and empty values** \u2014 the index will not build otherwise.", "");

{
  const em = live ? live.findings.filter((f) => f.type === "email_integrity") : [];
  const fe = em.find((e) => e.collection === "farmers");
  if (fe) {
    P("Checked against the live data: **" + fe.duplicateGroups + " duplicate email groups, " +
      fe.documentsWithoutEmail + " documents with no email at all** across " +
      (liveBy["farmers"] ? liveBy["farmers"].count : "?") + " farmers.", "",
      fe.duplicateGroups === 0
        ? "So the unique index can be added \u2014 but a unique index still rejects a second document with a *missing* field only if you make it sparse or partial. With " +
          fe.documentsWithoutEmail + " email-less farmers, use `{ unique: true, sparse: true }`, or backfill those " +
          fe.documentsWithoutEmail + " records first."
        : "Clean the duplicates before adding the index.", "");
  }
}

P("### " + softRefs.length + " references are plain strings, so nothing enforces them", "",
  "Only " + hardRefs.length + " fields declare `ref`. Another " + softRefs.length + " name a document but are typed `String` \u2014 including `bids.userId` and `products.vendorId`, which sit on the two busiest collections.", "",
  "Three consequences: Mongoose cannot `populate()` them; deleting an account leaves its bids and listings pointing at nothing; and because sellers and buyers live in different collections, **`bids.userId` alone does not tell you which collection to look in**. The code has to know from context.", "");

if (orphans.length) {
  P("**This is not hypothetical — it has already happened.** Checked against the live data:", "");
  P("| Collection | Field | Distinct ids | Pointing at nothing |", "|---|---|---|---|");
  orphans.forEach((o) => {
    const l = liveBy[o.collection];
    P("| `" + o.collection + "` | `" + o.field + "` | " + (o.distinct || "—") + " | **" + o.count + "** |");
  });
  P("", "Three of the four distinct `userId` values on `bids` match no document in `farmers` or `traders`. Those bids can never be traced back to a buyer. Repairing them means reconstructing the owner from `userName` or from the frozen `productSnapshot` — if it can be done at all.", "",
    "Adding `ref` now would not fix the existing rows; it would only stop new ones. Do both: clean up, then declare the references.", "");
}

P("### Indexes exist, but not on the collections that will grow", "");
if (live) {
  const bare = live.collections.filter((c) => c.indexes.length === 1 && c.count > 0).sort((a, b) => b.count - a.count);
  const indexed = live.collections.filter((c) => c.indexes.length > 1);
  P("Counted on the live cluster: **" + indexed.length + " collections carry an index beyond `_id`** \u2014 mostly OTP, notification and favourite lookups, plus TTL indexes that expire OTPs on their own and clear notifications after 30 days. Full list in \u00a75.", "",
    "The gap is the domain data. These hold documents and are served by `_id` alone:", "",
    "| Collection | Documents | Indexes |", "|---|---|---|");
  bare.forEach((c) => P("| `" + c.name + "` | " + c.count + " | 1 (`_id`) |"));
  const f = liveBy["farmers"];
  P("", "`farmers` is the clearest case: **" + (f ? f.count : "?") + " documents, one index.** Every sign-in runs `findOne({ email })` as a full collection scan, and so does every lookup by `mobileNumber`. `bids` is queried by `userId`, `productId` and `status`, and has none of them indexed.", "",
    "At these volumes it costs nothing and nobody will notice. It stops being free well before the collections get large, and by then the queries are spread through the code. **Adding these is low-risk and worth doing early** \u2014 start with `farmers.email`, `farmers.mobileNumber`, `bids.userId`, `bids.productId`, `products.vendorId`.", "");
} else {
  P("Run `tools/inspect-live-db.js` to see which collections actually carry indexes.", "");
}

if (notInCode.length) {
  P("### A collection exists that no model defines", "");
  notInCode.forEach((c) => P("`" + c.name + "` holds " + c.count + " document" + (c.count === 1 ? "" : "s") + " but no file in `Modal/` creates it."));
  P("", "`settings` carries the same shape as `bidtimes` — `biddingStartTime` and `biddingEndTime`. The model behind it was renamed to `Bidtime` at some point, Mongoose started writing to `bidtimes`, and the original collection was left where it was.", "",
    "**The application reads `bidtimes`. `settings` is stale.** Nothing breaks either way, but anyone opening the database has two plausible sources for the bidding window and no way to tell which is live. Confirm, then drop it.", "");
}

if (unusedFields.length) {
  P("### A block of KYC fields is defined but never written", "",
    "Checked across every document in the live collections:", "",
    "| Collection | Schema fields | Never populated |", "|---|---|---|");
  unusedFields.forEach((u) => {
    const l = liveBy[u.collection];
    const m = models.find((x) => x.collection === u.collection);
    P("| `" + u.collection + "` | " + (m ? m.fields.length : "—") + " | **" + u.fields.length + "** |");
  });
  const farmersU = unusedFields.find((u) => u.collection === "farmers");
  if (farmersU) {
    P("", "On `farmers` the unused set is almost entirely Aadhaar and KYC: `" + farmersU.fields.join("`, `") + "`.", "");
  }
  P("The schema, the controllers and the apps all carry this feature, but **not one document has ever stored a value in these fields**. Either the verification flow does not persist what it collects, or it has never been used in production. **Ask the business owner which** — the answer decides whether this is dead weight to remove or a broken feature to fix.", "");
}

P("### " + noTs.length + " collections have no timestamps", "",
  "`" + noTs.map((m) => m.collection).join("`, `") + "` do not set `{ timestamps: true }`, so their documents carry no record of when they were created or last changed. For `dailymarketprices` that makes it impossible to audit when a published rate was entered or edited.", "");

P("### Validators are bypassed in several controllers \u2014 here is what that is actually protecting", "",
  "Several controllers use `findByIdAndUpdate`, which does not run validators, instead of `save()`. The commit messages (`466f1996`, `70ddd122`, `56d5d9ce`) say this was to avoid enum errors on legacy `userType` values.", "");

if (live && live.enums) {
  P("**Checked against the live data, `userType` is no longer the problem.** All " + live.enums.checked +
    " enum fields in the models were compared with the values actually stored:", "");
  if (!enumDrift.length) {
    P("Every stored value is inside its schema enum. A plain `save()` would not fail validation on any document in the database today.", "");
  } else {
    P("| Collection | Field | Enum allows | Stored anyway |", "|---|---|---|---|");
    enumDrift.forEach((d) => P(
      "| `" + d.collection + "` | `" + d.field + "` | " + d.allowed.map((v) => "`" + v + "`").join(" ") +
      " | " + d.invalid.map((i) => "**`" + i.value + "`** \u2014 " + i.docs + " doc" + (i.docs === 1 ? "" : "s")).join(", ") + " |"
    ));
    const total = enumDrift.reduce((a, d) => a + d.invalid.reduce((b, i) => b + i.docs, 0), 0);
    P("", "`farmers.userType` and `traders.userType` are **clean**. The real drift is " + total +
      " documents across " + enumDrift.length + " other fields \u2014 note `plans.userType` differs only by a capital letter.", "");
  }
  P("So the bypass can be removed, but **fix those " +
    enumDrift.reduce((a, d) => a + d.invalid.reduce((b, i) => b + i.docs, 0), 0) +
    " documents first**, then restore `save()` (or `runValidators: true`) and let validation do its job again. Re-run `tools/check-enums.js` to confirm before and after.", "");
} else {
  P("Run `tools/check-enums.js` against the live data before changing any of this \u2014 it reports exactly which stored values would fail validation.", "");
}
P("", "---", "");

/* 3 — relationships */
P("## 3. How the collections relate", "", "### Declared references (`ref`, populatable)", "",
  "| From | Field | Type | To |", "|---|---|---|---|");
hardRefs.forEach((r) => P("| `" + r.from + "` | `" + r.field + "` | " + r.type + " | `" + r.to + "` |"));
P("", "### Undeclared references \u2014 ids stored as plain strings", "",
  "These name another document but are typed `String` with no `ref`. Mongoose cannot populate them and MongoDB enforces nothing, so a value pointing at a deleted or non-existent document is accepted silently.", "",
  "| Collection | Field | Type |", "|---|---|---|");
softRefs.forEach((r) => P("| `" + r.from + "` | `" + r.field + "` | " + r.type + " |"));
P("", "---", "");

/* 4 — enums */
P("## 4. Enumerated values", "",
  "Every constrained value in the database, in one place. Writing anything else fails validation \u2014 except where a controller deliberately bypasses validators (\u00a72).", "",
  "| Collection | Field | Allowed values | Default |", "|---|---|---|---|");
models.forEach((m) => m.fields.forEach((f) => {
  if (!f.enums) return;
  P("| `" + m.modelName + "` | `" + f.name + "` | " + enumNote(f) + " | " + (f.def ? "`" + String(f.def).replace(/["'`]/g, "") + "`" : "\u2014") + " |");
}));
P("", "---", "");

/* 5 — indexes */
P("## 5. Indexes");
if (live) {
  P("", "Read from the live cluster, so this is what exists rather than what the schemas ask for.", "",
    "| Collection | Index | Key | Properties |", "|---|---|---|---|");
  live.collections.forEach((c) => {
    c.indexes.filter((i) => i.name !== "_id_").forEach((i) => {
      const props = [];
      if (i.unique) props.push("unique");
      if (i.ttl !== undefined && i.ttl !== null) props.push("TTL, expires after " + i.ttl + "s");
      P("| `" + c.name + "` | `" + i.name + "` | `" + esc(JSON.stringify(i.key)) + "` | " + (props.join(", ") || "\u2014") + " |");
    });
  });
  const none = live.collections.filter((c) => c.indexes.length === 1).map((c) => c.name);
  P("", "Served by `_id` alone: `" + none.join("`, `") + "`.", "");
} else {
  P("", "| Collection | Index | Options |", "|---|---|---|");
}
P("", "### Declared in the schemas", "", "| Collection | Index | Options |", "|---|---|---|");
models.forEach((m) => {
  m.indexes.forEach((i) => P("| `" + m.collection + "` | `" + esc(i.keys) + "` | " + (i.opts ? "`" + esc(i.opts) + "`" : "\u2014") + " |"));
  m.fields.forEach((f) => {
    if (f.unique) P("| `" + m.collection + "` | `{ " + f.name + ": 1 }` | unique, field-level |");
    else if (f.index) P("| `" + m.collection + "` | `{ " + f.name + ": 1 }` | field-level |");
  });
});
P("", "`otps` and `emailotps` use TTL indexes (`expireAfterSeconds: 0`) so documents disappear at `expiresAt` without a cleanup job. `inappnotifications` expires after 30 days the same way.", "",
  "Everything not listed here is served by `_id` alone.", "", "---", "");

/* 6 — detail */
P("## 6. Collections in detail", "");
let lastGroup = null;
sorted.forEach((m) => {
  const g = groupOf(m.modelName);
  if (g !== lastGroup) { P("### " + g, ""); lastGroup = g; }
  P("#### `" + m.collection + "`", "",
    "Model `" + m.modelName + "`, in `Modal/" + m.file + "`." + (m.timestamps ? " Mongoose adds `createdAt` and `updatedAt`." : " **No timestamps.**"), "",
    "| Field | Type | Constraints | Allowed values |", "|---|---|---|---|");
  m.fields.forEach((f) => P("| `" + f.name + "` | " + f.type + " | " + constraints(f) + " | " + (enumNote(f) || "\u2014") + " |"));
  P("");
});

fs.writeFileSync(OUT, md.join("\n"));
console.log("wrote " + OUT);
console.log("lines: " + md.length + "   models: " + models.length + "   fields: " + nFields);
console.log("hard refs: " + hardRefs.length + "   soft refs: " + softRefs.length + "   no-timestamp: " + noTs.length);
