const mongoose = require("mongoose");

const emailOtpSchema = new mongoose.Schema(
    {
        email: { type: String, required: true, index: true, lowercase: true },
        otp: { type: String, required: true },
        userType: { type: String, enum: ["farmer", "trader"], required: true },
        expiresAt: {
            type: Date,
            required: true,
            default: () => new Date(Date.now() + 10 * 60 * 1000),
        },
    },
    { timestamps: true }
);

emailOtpSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model("EmailOtp", emailOtpSchema);
