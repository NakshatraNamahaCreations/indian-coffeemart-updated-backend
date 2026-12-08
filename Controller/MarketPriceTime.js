const MarketPriceTime = require("../Modal/MarketPriceTime");

exports.getMarketPriceTime = async (req, res) => {
    try {
        const doc = await MarketPriceTime.findOne();
        res.status(200).json({ success: true, time: doc?.time || "14:00", updatedAt: doc?.updatedAt || null });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

exports.setMarketPriceTime = async (req, res) => {
    try {
        const { time, updatedBy } = req.body;

        if (!time) {
            return res.status(400).json({ success: false, message: "Time is required" });
        }

        const doc = await MarketPriceTime.findOneAndUpdate(
            {},
            { time, updatedBy: updatedBy || "" },
            { upsert: true, new: true }
        );

        res.status(200).json({ success: true, message: "Market price time updated", data: doc });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};
