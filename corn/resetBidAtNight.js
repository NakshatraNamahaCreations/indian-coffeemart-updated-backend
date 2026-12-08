const cron = require("node-cron");
const Product = require("../Modal/Product");

console.log("🌙 Bid auto-disable at 2:52 PM cron started");

// Run every day at 2:52 PM IST
cron.schedule("52 14 * * *", async () => {
    try {
        const result = await Product.updateMany(
            { bidActive: true },
            { bidActive: false, bidActivatedAt: null }
        );

        if (result.modifiedCount > 0) {
            console.log(`🌙 2:52 PM: Auto-disabled bidding for ${result.modifiedCount} product(s)`);
        }
    } catch (error) {
        console.error("❌ Night bid reset cron error:", error.message);
    }
}, {
    timezone: "Asia/Kolkata",
});
