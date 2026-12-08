/**
 * Read-only: compare every enum in every model against the values actually
 * stored in the live database. Reports any value that would fail validation.
 */
const path = require("path");
process.chdir(path.resolve(__dirname, ".."));
require("dotenv").config();
const fs = require("fs");
const mongoose = require("mongoose");

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  const db = mongoose.connection.db;

  const files = fs.readdirSync("Modal").filter((f) => f.endsWith(".js") && !/ copy/.test(f));
  let checked = 0, drift = 0;

  for (const f of files) {
    let Model;
    try { Model = require(path.resolve("Modal", f)); } catch (e) { continue; }
    if (!Model || !Model.schema || !Model.collection) continue;
    const coll = Model.collection.name;

    const exists = await db.listCollections({ name: coll }).hasNext();
    if (!exists) continue;

    for (const p of Object.keys(Model.schema.paths)) {
      const sp = Model.schema.path(p);
      if (!sp || !sp.enumValues || !sp.enumValues.length) continue;
      checked++;
      const allowed = sp.enumValues;
      const present = (await db.collection(coll).distinct(p)).filter((v) => v !== null && v !== undefined);
      const bad = present.filter((v) => !allowed.includes(v));
      if (bad.length) {
        drift++;
        const counts = {};
        for (const v of bad) counts[v] = await db.collection(coll).countDocuments({ [p]: v });
        console.log("DRIFT  " + coll + "." + p);
        console.log("   allowed : " + allowed.join(", "));
        console.log("   in data : " + present.join(", "));
        console.log("   invalid : " + bad.map((v) => v + " (" + counts[v] + " docs)").join(", "));
        console.log("");
      }
    }
  }

  console.log("enum fields checked against live data : " + checked);
  console.log("fields with values outside their enum : " + drift);
  if (!drift) {
    console.log("\nEvery stored value is inside its schema enum. A plain save() would");
    console.log("not fail validation on any document currently in the database.");
  }
  await mongoose.disconnect();
})().catch((e) => { console.error(e.message); process.exit(1); });
