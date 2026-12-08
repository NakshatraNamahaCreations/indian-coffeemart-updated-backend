const mongoose = require("mongoose");

const MarketPriceTimeSchema = new mongoose.Schema(
    {
        time: { type: String, default: "14:00" },
        updatedBy: { type: String, default: "" },
    },
    { timestamps: true }
);

module.exports = mongoose.model("MarketPriceTime", MarketPriceTimeSchema);
