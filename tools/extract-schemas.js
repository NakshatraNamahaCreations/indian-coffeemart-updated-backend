/* Extract every Mongoose schema in Modal/ into a structured JSON description. */
const fs = require("fs");
const path = require("path");
const BE = path.resolve(__dirname, "..");

function strip(s) {
  s = s.replace(/\/\*[\s\S]*?\*\//g, "");
  s = s.split(/\r?\n/).filter((l) => !/^\s*\/\//.test(l)).join("\n");
  // trailing line comments too: `{ type: String }, // HH:MM` would otherwise
  // read as a field named HH. The [^:] guard keeps http:// intact.
  return s.replace(/(^|[^:])\/\/[^\n]*$/gm, "$1");
}

/* mongoose-legacy-pluralize, close enough for these names */
function pluralize(n) {
  const w = n.toLowerCase();
  if (/(s|x|z|ch|sh)$/.test(w)) return w + "es";
  if (/[^aeiou]y$/.test(w)) return w.slice(0, -1) + "ies";
  return w + "s";
}

/* find the matching close brace/paren for the opener at index i */
function matchEnd(src, i, open, close) {
  let d = 0;
  for (; i < src.length; i++) {
    if (src[i] === open) d++;
    else if (src[i] === close) { d--; if (d === 0) return i; }
  }
  return -1;
}

function parseModel(file) {
  const raw = fs.readFileSync(path.join(BE, "Modal", file), "utf8");
  const src = strip(raw);

  const mm = src.match(/mongoose\.model\(\s*["']([^"']+)["']\s*,\s*([A-Za-z_$][\w$]*)\s*(?:,\s*["']([^"']+)["'])?\s*\)/);
  const modelName = mm ? mm[1] : file.replace(/\.js$/, "");
  const explicitCollection = mm && mm[3] ? mm[3] : null;

  const s = src.search(/new\s+mongoose\.Schema\s*\(/);
  if (s < 0) return null;
  const openParen = src.indexOf("(", s);
  const endParen = matchEnd(src, openParen, "(", ")");
  const schemaArgs = src.slice(openParen + 1, endParen);

  const openBrace = schemaArgs.indexOf("{");
  const endBrace = matchEnd(schemaArgs, openBrace, "{", "}");
  const defBlock = schemaArgs.slice(openBrace + 1, endBrace);
  const optsBlock = schemaArgs.slice(endBrace + 1);

  const timestamps = /timestamps\s*:\s*true/.test(optsBlock);

  /* walk top-level keys of defBlock */
  const fields = [];
  let i = 0, depth = 0;
  while (i < defBlock.length) {
    const ch = defBlock[i];
    if (ch === "{" || ch === "[") { depth++; i++; continue; }
    if (ch === "}" || ch === "]") { depth--; i++; continue; }
    if (depth === 0 && /[A-Za-z_$"']/.test(ch)) {
      const rest = defBlock.slice(i);
      const km = rest.match(/^["']?([A-Za-z_$][\w$]*)["']?\s*:/);
      if (km) {
        const valStart = i + km[0].length;
        // find end of this field's value: next top-level comma
        let j = valStart, d2 = 0, inStr = null;
        for (; j < defBlock.length; j++) {
          const c = defBlock[j];
          if (inStr) { if (c === inStr && defBlock[j - 1] !== "\\") inStr = null; continue; }
          if (c === '"' || c === "'" || c === "`") { inStr = c; continue; }
          if (c === "{" || c === "[" || c === "(") d2++;
          else if (c === "}" || c === "]" || c === ")") { if (d2 === 0) break; d2--; }
          else if (c === "," && d2 === 0) break;
        }
        const val = defBlock.slice(valStart, j).trim();
        fields.push({ name: km[1], raw: val });
        i = j + 1;
        continue;
      }
    }
    i++;
  }

  const described = fields.map((f) => {
    const v = f.raw;
    let type = null, isArray = false, ref = null, def = null, required = false, enums = null, unique = false, idx = false;

    let core = v;
    if (/^\[/.test(v)) { isArray = true; core = v.replace(/^\[\s*/, "").replace(/\s*\]$/, ""); }

    const tm = core.match(/(?:^|[{,]\s*)type\s*:\s*([A-Za-z_$][\w$.]*|\[[^\]]*\])/);
    if (tm) type = tm[1];
    else if (/^(String|Number|Date|Boolean|Buffer|Map)\b/.test(core)) type = core.match(/^\w+/)[0];
    else if (/^mongoose\.Schema\.Types\.(\w+)/.test(core)) type = "ObjectId";
    else if (/^\{/.test(core)) type = "Object";

    if (/Schema\.Types\.ObjectId/.test(core)) type = "ObjectId";
    if (/Schema\.Types\.Mixed/.test(core)) type = "Mixed";

    const rm = core.match(/ref\s*:\s*["']([^"']+)["']/);
    if (rm) ref = rm[1];
    const dm = core.match(/default\s*:\s*([^,}\]]+)/);
    if (dm) def = dm[1].trim();
    if (/required\s*:\s*true/.test(core) || /required\s*:\s*\[/.test(core)) required = true;
    if (/unique\s*:\s*true/.test(core)) unique = true;
    if (/index\s*:\s*true/.test(core)) idx = true;
    const em = core.match(/enum\s*:\s*\[([^\]]*)\]/);
    if (em) enums = em[1].split(",").map((e) => e.trim().replace(/^["']|["']$/g, "")).filter(Boolean);

    if (!type && /^\{/.test(v)) type = "Object";
    if (!type) type = "?";

    return { name: f.name, type: isArray ? type + "[]" : type, ref, def, required, enums, unique, index: idx };
  });

  /* explicit index() calls */
  const indexes = [];
  const ire = /\w+Schema\.index\(\s*(\{[^}]*\})\s*(?:,\s*(\{[^}]*\}))?\s*\)/g;
  let x;
  while ((x = ire.exec(src))) indexes.push({ keys: x[1].replace(/\s+/g, " "), opts: x[2] ? x[2].replace(/\s+/g, " ") : null });

  return {
    file,
    modelName,
    collection: explicitCollection || pluralize(modelName),
    timestamps,
    fields: described,
    indexes,
  };
}

const files = fs.readdirSync(path.join(BE, "Modal")).filter((f) => f.endsWith(".js") && !/ copy/.test(f));
const models = [];
files.forEach((f) => {
  try {
    const m = parseModel(f);
    if (m) models.push(m); else console.error("no schema found in " + f);
  } catch (e) { console.error("FAILED " + f + ": " + e.message); }
});

fs.writeFileSync(path.join(__dirname, "models.json"), JSON.stringify(models, null, 2));
console.log("models parsed: " + models.length + " (of " + files.length + " files)");
console.log("\ncollection names (mongoose will create these):");
models.forEach((m) => console.log("  " + m.collection.padEnd(28) + m.modelName.padEnd(26) + m.fields.length + " fields" + (m.timestamps ? ", timestamps" : "")));
