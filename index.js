const express = require("express");
const app = express();
const mongoose = require("mongoose");
const cors = require("cors");
const morgan = require("morgan");
require("dotenv").config();
const cookieParser = require("cookie-parser");

mongoose
    .connect(process.env.MONGO_URI, {
        // useNewUrlParser: true,
        // useUnifiedTopology: true,
    })
    .then(() =>
        console.log("=============MongoDb Database connected successfuly")
    )
    .catch((err) => console.log("Database Not connected !!!", err));


app.use(cors());
// Media files are now served via Cloudinary CDN — local /uploads static serving removed

app.use(express.json({ limit: "10mb" }));
app.use(cookieParser());
app.use(morgan("dev"));
app.use(express.urlencoded({ extended: true }));

// ─── Authentication ──────────────────────────────────────────────────────────
// attachUser reads the bearer token on every request and never rejects.
// requireAuth protects everything under /api except the public allowlist in
// middleware/auth.js — but only once AUTH_ENFORCE=true. Until then it logs
// unauthenticated calls and lets them through, so apps already installed on
// people's phones keep working while the updated ones roll out.
const { attachUser, requireAuth, ENFORCE: AUTH_ENFORCED } = require("./middleware/auth");
app.use(attachUser);
app.use("/api", requireAuth);

const adminRoute = require("./Route/Admin");
const categoryRoute = require("./Route/Category");
const SubcategoryRoute = require("./Route/Subcategory");
const VendorRoute = require("./Route/Vendoruser");
const BannerRoute = require("./Route/Banner");
const Subsubcategory = require("./Route/Subsubcategory")
const WeightunitRoute = require("./Route/Weightunit");
const ProductsRoute = require("./Route/Product");
const DailymarketpriceRoute = require("./Route/Dailymarketprice");
const TraderRoute = require("./Route/Trader");
const BidRoute = require("./Route/Bid");
const DailymarketcategoryRoute = require("./Route/Dailynarketcategory");
const favoriteRoute = require("./Route/Favurite");
const PaymentRoute = require("./Route/Payment");
const farmerRoute = require("./Route/Farmer");
const requirementRoute = require("./Route/Addrequirement");
const farmerbannerRoute = require("./Route/Farmerbanner");
const notificationRoute = require("./Route/Notification");
const planRoute = require("./Route/Plan");
const couponRoute = require("./Route/Coupon");
const traderSubscriptionRoute = require("./Route/TraderSubscription");
const farmerSubscriptionRoute = require("./Route/FarmerSubscription");
const { startResetSellingCron } = require("./corn/resetSellingDaily");
const { startResetMonthlyListingsCron } = require("./corn/resetMonthlyListings");
const deleteuserRoute = require("./Route/Deleteuser");
const gstVerificationRoute = require("./Route/GstVerification");
const accountDeletionRoute = require("./Route/AccountDeletion");
const settingsRoute = require("./Route/BidTime");
const applePaymentRoute = require("./Route/ApplePayment");
const marketPriceTimeRoute = require("./Route/MarketPriceTime");
const aadhaarRoute = require("./Route/Aadhaar");

app.use("/api/settings", settingsRoute);
app.use("/api/market-price-time", marketPriceTimeRoute);
app.use("/api", adminRoute);
app.use("/api", categoryRoute);
app.use("/api", VendorRoute);
app.use("/api", BannerRoute);
app.use("/api", SubcategoryRoute);
app.use("/api", Subsubcategory);
app.use("/api", WeightunitRoute);
app.use("/api", ProductsRoute);
app.use("/api/dailymarket-price", DailymarketpriceRoute);
app.use("/api", TraderRoute);
app.use("/api/bids", BidRoute);
app.use("/api/dailymarket-category", DailymarketcategoryRoute);
app.use("/api/favorite", favoriteRoute);
app.use("/api/payment", PaymentRoute);
app.use("/api/farmer", farmerRoute);
app.use("/api/requirement", requirementRoute);
app.use("/api/farmerbanner", farmerbannerRoute);
app.use("/api/notification", notificationRoute);
app.use("/api/plan", planRoute);
app.use("/api/coupon", couponRoute);
app.use("/api/trader-subscription", traderSubscriptionRoute);
app.use("/api/farmer-subscription", farmerSubscriptionRoute);
app.use("/api/deleteuser", deleteuserRoute);
app.use("/api/gst", gstVerificationRoute);
app.use("/api/account-deletion", accountDeletionRoute);
app.use("/api/payments/apple", applePaymentRoute);
app.use("/api/aadhaar", aadhaarRoute);


startResetSellingCron();
startResetMonthlyListingsCron();

const PORT = process.env.PORT || 8000;
require("./corn/unlockProduct");
require("./corn/resetBidAtNight");

app.get("/test", (req, res) => {
    res.status(200).json({ message: "Welcome to Suman Back end" });
});

// ─── Global error handler (must be last) ─────────────────────────────────────
app.use((err, req, res, next) => {
    console.error("❌ Error:", err.message);

    // File-size exceeded
    if (err.code === "LIMIT_FILE_SIZE") {
        return res.status(400).json({ success: false, message: "File is too large." });
    }

    // Any multer error
    if (err.name === "MulterError") {
        return res.status(400).json({ success: false, message: `Upload error: ${err.message}` });
    }

    // Everything else
    return res.status(err.status || 500).json({
        success: false,
        message: err.message || "Internal server error",
    });
});

app.listen(PORT, () => {
    console.log("Server is running on", PORT);
    console.log(
        AUTH_ENFORCED
            ? "🔒 AUTH_ENFORCE=true — a valid token is required on protected routes"
            : "🔓 AUTH_ENFORCE is off — tokens are issued and read, but requests without one still pass. Flip it in .env once the updated apps have rolled out."
    );
});
