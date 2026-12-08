const Settings = require("../Modal/BidTime");

const DEFAULT = { biddingStartTime: "11:00", biddingEndTime: "20:00" };

// Strip seconds if browser sends HH:MM:SS, keep only HH:MM
const normalizeTime = (val) => {
  const str = String(val || "").trim();
  const match = str.match(/^(\d{1,2}):(\d{2})/);
  if (!match) return null;
  const h = String(match[1]).padStart(2, "0");
  const m = match[2];
  const hNum = parseInt(h, 10);
  const mNum = parseInt(m, 10);
  if (hNum > 23 || mNum > 59) return null;
  return `${h}:${m}`;
};

// GET /api/settings
exports.getSettings = async (req, res) => {
  try {
    let doc = await Settings.findOne();
    if (!doc) doc = await Settings.create(DEFAULT);
    res.json({ success: true, data: doc });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// PUT /api/settings
exports.updateSettings = async (req, res) => {
  try {
    const start = normalizeTime(req.body.biddingStartTime);
    const end   = normalizeTime(req.body.biddingEndTime);

    if (!start || !end) {
      return res.status(400).json({ success: false, message: "Valid biddingStartTime and biddingEndTime are required (HH:MM)" });
    }

    let doc = await Settings.findOne();
    if (!doc) {
      doc = await Settings.create({ biddingStartTime: start, biddingEndTime: end });
    } else {
      doc.biddingStartTime = start;
      doc.biddingEndTime   = end;
      await doc.save();
    }

    res.json({ success: true, data: doc, message: "Settings updated successfully" });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};
