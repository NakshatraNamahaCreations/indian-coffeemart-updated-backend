const mongoose = require("mongoose");

const settingsSchema = new mongoose.Schema(
  {
    biddingStartTime: { type: String, default: "11:00" }, // HH:MM 24-hour
    biddingEndTime: { type: String, default: "20:00" }, // HH:MM 24-hour
  },
  { timestamps: true }
);

module.exports = mongoose.model("Bidtime", settingsSchema);
