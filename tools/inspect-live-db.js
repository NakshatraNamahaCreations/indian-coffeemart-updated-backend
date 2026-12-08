/**
 * Read-only inspection of the live database.
 *
 * Reports what is actually there — collections, document counts, real indexes,
 * which schema fields are actually populated, and the data-quality problems a
 * new team would otherwise discover the hard way.
 *
 * Writes nothing. Run with:  node tools/inspect-live-db.js
 */
const path = require("path");
process.chdir(path.resolve(__dirname, ".."));
require("dotenv").config();

const mongoose = require("mongoose");
const fs = require("fs");

const models = require(path.join(__dirname, "models.json"));
const byCollection = {};
models.forEach((m) => (byCollection[m.collection] = m));

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  const db = mongoose.connection.db;
  console.log("database : " + db.databaseName);
  console.log("");

  const cols = (await db.listCollections().toArray()).map((c) => c.name).sort();

  const report = { database: db.databaseName, collections: [], findings: [] };

  /* ---- per collection ---- */
  console.log("COLLECTION".padEnd(26) + "DOCS".padStart(8) + "  INDEXES  IN CODE?");
  console.log("-".repeat(64));
  for (const name of cols) {
    const count = await db.collection(name).countDocuments();
    const idx = await db.collection(name).indexes();
    const inCode = !!byCollection[name];
    console.log(
      name.padEnd(26) + String(count).padStart(8) + "  " + String(idx.length).padStart(7) +
      "  " + (inCode ? "yes" : "NOT IN CODE")
    );
    report.collections.push({
      name, count, inCode,
      indexes: idx.map((i) => ({ name: i.name, key: i.key, unique: !!i.unique, ttl: i.expireAfterSeconds })),
    });
  }

  /* collections defined in code but absent from the database */
  const missing = Object.keys(byCollection).filter((c) => !cols.includes(c));
  if (missing.length) {
    console.log("\nDefined in code but not present in the database (never written to):");
    missing.forEach((m) => console.log("  " + m));
    report.findings.push({ type: "unused_collections", collections: missing });
  }

  /* ---- field population, for the big three ---- */
  console.log("\n\nFIELD USE — how many documents actually carry each schema field");
  for (const cname of ["farmers", "traders", "products", "bids"]) {
    if (!cols.includes(cname) || !byCollection[cname]) continue;
    const total = await db.collection(cname).countDocuments();
    if (!total) continue;
    const fields = byCollection[cname].fields.map((f) => f.name);
    const counts = {};
    for (const f of fields) {
      counts[f] = await db.collection(cname).countDocuments({ [f]: { $exists: true, $ne: null } });
    }
    const never = fields.filter((f) => counts[f] === 0);
    const always = fields.filter((f) => counts[f] === total);
    console.log("\n  " + cname + "  (" + total + " docs, " + fields.length + " schema fields)");
    console.log("    always present : " + always.length);
    console.log("    never used     : " + never.length + (never.length ? "  ->  " + never.join(", ") : ""));
    if (never.length) report.findings.push({ type: "unused_fields", collection: cname, fields: never });
  }

  /* ---- data quality ---- */
  console.log("\n\nDATA QUALITY");

  // duplicate / missing emails on farmers (traders has a unique index, farmers does not)
  for (const cname of ["farmers", "traders"]) {
    if (!cols.includes(cname)) continue;
    const dupes = await db.collection(cname).aggregate([
      { $match: { email: { $nin: [null, ""] } } },
      { $group: { _id: { $toLower: "$email" }, n: { $sum: 1 } } },
      { $match: { n: { $gt: 1 } } },
      { $sort: { n: -1 } },
      { $limit: 10 },
    ]).toArray();
    const noEmail = await db.collection(cname).countDocuments({ $or: [{ email: null }, { email: "" }, { email: { $exists: false } }] });
    console.log("\n  " + cname);
    console.log("    duplicate emails : " + dupes.length + (dupes.length ? "  (" + dupes.reduce((a, d) => a + d.n, 0) + " documents involved)" : ""));
    console.log("    missing email    : " + noEmail);
    if (dupes.length || noEmail) {
      report.findings.push({ type: "email_integrity", collection: cname, duplicateGroups: dupes.length, documentsWithoutEmail: noEmail });
    }
  }

  /* Every enum in every model, against the values actually stored.
     Read the enum off the live Mongoose schema, not off models.json — the
     models build their enums from constants/userTypes.js, which a static
     parse cannot resolve. Reading models.json here produced a false
     "every userType is illegal" report. */
  console.log("\n  enum values vs the data");
  const modelFiles = fs.readdirSync(path.resolve(__dirname, "..", "Modal"))
    .filter((f) => f.endsWith(".js") && !/ copy/.test(f));
  let enumsChecked = 0;
  const drift = [];
  for (const f of modelFiles) {
    let Model;
    try { Model = require(path.resolve(__dirname, "..", "Modal", f)); } catch (e) { continue; }
    if (!Model || !Model.schema || !Model.collection) continue;
    const coll = Model.collection.name;
    if (!cols.includes(coll)) continue;
    for (const p of Object.keys(Model.schema.paths)) {
      const sp = Model.schema.path(p);
      if (!sp || !sp.enumValues || !sp.enumValues.length) continue;
      enumsChecked++;
      const allowed = sp.enumValues;
      const present = (await db.collection(coll).distinct(p)).filter((v) => v !== null && v !== undefined);
      const bad = present.filter((v) => !allowed.includes(v));
      if (!bad.length) continue;
      const counts = {};
      for (const v of bad) counts[v] = await db.collection(coll).countDocuments({ [p]: v });
      drift.push({ collection: coll, field: p, allowed, present, invalid: bad.map((v) => ({ value: v, docs: counts[v] })) });
      console.log("    DRIFT  " + coll + "." + p + "  invalid: " + bad.map((v) => v + " (" + counts[v] + ")").join(", "));
    }
  }
  console.log("    enum fields checked : " + enumsChecked);
  console.log("    fields with drift   : " + drift.length);
  report.enums = { checked: enumsChecked, drift };
  if (drift.length) report.findings.push({ type: "enum_drift", fields: drift });

  // orphaned references on the two string-typed links
  if (cols.includes("bids") && cols.includes("farmers") && cols.includes("traders")) {
    const bidUserIds = await db.collection("bids").distinct("userId");
    const farmerIds = new Set((await db.collection("farmers").find({}, { projection: { _id: 1 } }).toArray()).map((d) => String(d._id)));
    const traderIds = new Set((await db.collection("traders").find({}, { projection: { _id: 1 } }).toArray()).map((d) => String(d._id)));
    const orphan = bidUserIds.filter((id) => id && !farmerIds.has(String(id)) && !traderIds.has(String(id)));
    const inFarmers = bidUserIds.filter((id) => farmerIds.has(String(id))).length;
    const inTraders = bidUserIds.filter((id) => traderIds.has(String(id))).length;
    console.log("\n  bids.userId  (plain String, no ref)");
    console.log("    distinct ids   : " + bidUserIds.length);
    console.log("    found in farmers: " + inFarmers + "    in traders: " + inTraders);
    console.log("    orphaned       : " + orphan.length);
    if (orphan.length) report.findings.push({ type: "orphaned_refs", collection: "bids", field: "userId", distinct: bidUserIds.length, count: orphan.length });
  }

  if (cols.includes("products") && cols.includes("farmers")) {
    const vendorIds = await db.collection("products").distinct("vendorId");
    const farmerIds = new Set((await db.collection("farmers").find({}, { projection: { _id: 1 } }).toArray()).map((d) => String(d._id)));
    const traderIds = cols.includes("traders")
      ? new Set((await db.collection("traders").find({}, { projection: { _id: 1 } }).toArray()).map((d) => String(d._id)))
      : new Set();
    const orphan = vendorIds.filter((id) => id && !farmerIds.has(String(id)) && !traderIds.has(String(id)));
    console.log("\n  products.vendorId  (plain String, no ref)");
    console.log("    distinct ids   : " + vendorIds.length);
    console.log("    orphaned       : " + orphan.length);
    report.findings.push({ type: "orphaned_refs", collection: "products", field: "vendorId", distinct: vendorIds.length, count: orphan.length });
  }

  // bid status spread — tells you what the workflow actually does
  if (cols.includes("bids")) {
    const spread = await db.collection("bids").aggregate([
      { $group: { _id: "$status", n: { $sum: 1 } } }, { $sort: { n: -1 } },
    ]).toArray();
    console.log("\n  bids.status spread");
    spread.forEach((s) => console.log("    " + String(s._id).padEnd(18) + s.n));
    report.findings.push({ type: "bid_status_spread", spread: spread.map((s) => ({ status: s._id, count: s.n })) });
  }

  fs.writeFileSync(path.join(__dirname, "live-db-report.json"), JSON.stringify(report, null, 2));
  console.log("\n\nwrote tools/live-db-report.json");
  await mongoose.disconnect();
})().catch((e) => {
  console.error("inspection failed:", e.message);
  process.exit(1);
});
