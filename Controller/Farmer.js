const Farmer = require("../Modal/Farmer");
const bcrypt = require("bcryptjs");
const { signToken } = require("../utils/jwt");
const Otp = require("../Modal/Otp");
const sendOtpSms = require("../utils/sendOtpSms");
const sendPushNotification = require("../utils/sendPushNotification");
const InAppNotification = require("../Modal/Notification");
const Product = require("../Modal/Product");
const FarmerSubscription = require("../Modal/FarmerSubscription");
const { cloudinary } = require("../utils/cloudinaryConfig");

exports.register = async (req, res) => {
    try {
        const {
            userType,
            email,
            password,
            mobileNumber,
            state,
            district,
            townVillage,
            pincode,
            address,
            termsAccepted,
            firstName,
            lastName,
            businessName,
            panNumber,
            gstNumber,
            gstVerifiedData,
            bidLimit,
            aadhaarVerified,
            aadhaarName,
            aadhaarDob,
            aadhaarGender,
            aadhaarAddress,
            aadhaarDistrict,
            aadhaarState: aadhaarStateField,
            aadhaarPincode,
            aadhaarPhoto,
        } = req.body;

        if (!mobileNumber) {
            return res.status(400).json({
                success: false,
                message: "Mobile number is required",
            });
        }

        if (email) {
            const existingUser = await Farmer.findOne({ email });
            if (existingUser) {
                return res.status(400).json({
                    success: false,
                    message: "Email already exists",
                });
            }
        }

        const existingmobileNumberUser = await Farmer.findOne({ mobileNumber });
        if (existingmobileNumberUser) {
            return res.status(400).json({
                success: false,
                message: "Mobile number already exists",
            });
        }

        const hashedPassword = password ? await bcrypt.hash(password, 10) : undefined;
        const files = req.files || {};

        const farmer = new Farmer({
            userType,
            email: email || undefined,
            password: hashedPassword || undefined,
            mobileNumber,
            state,
            district,
            townVillage,
            pincode,
            address,
            termsAccepted,

            firstName,
            lastName,
            businessName,
            panNumber,
            gstNumber,
            gstVerifiedData: gstVerifiedData ? JSON.parse(gstVerifiedData) : undefined,

            aadhaarFront: files.aadhaarFront?.[0]?.path || req.body?.aadhaarFrontUrl || undefined,
            aadhaarBack: files.aadhaarBack?.[0]?.path || req.body?.aadhaarBackUrl || undefined,
            panImage: files.panImage?.[0]?.path || req.body?.panImageUrl || undefined,
            gstImage: files.gstImage?.[0]?.path || req.body?.gstImageUrl || undefined,
            registrationDocs: files.registrationDocs?.map((f) => f.path),

            aadhaarVerified: aadhaarVerified === "true",
            aadhaarVerifiedAt: aadhaarVerified === "true" ? new Date() : undefined,
            aadhaarName: aadhaarName || undefined,
            aadhaarDob: aadhaarDob || undefined,
            aadhaarGender: aadhaarGender || undefined,
            aadhaarAddress: aadhaarAddress || undefined,
            aadhaarDistrict: aadhaarDistrict || undefined,
            aadhaarState: aadhaarStateField || undefined,
            aadhaarPincode: aadhaarPincode || undefined,
            aadhaarPhoto: aadhaarPhoto || undefined,

            bidLimit: Number(bidLimit) || 5,
        });

        await farmer.save();

        try {
            await InAppNotification.create({
                userId: String(farmer._id),
                notificationType: "NEW_FARMER_REGISTRATION",
                thumbnailTitle: "New Farmer Registration",
                notifyTo: "admin",
                message: `New farmer registered: ${farmer.firstName || ""} ${farmer.lastName || ""} (${farmer.email})`,
                metaData: {
                    farmerId: String(farmer._id),
                    email: farmer.email,
                    mobileNumber: farmer.mobileNumber,
                    businessName: farmer.businessName,
                },
                status: "unread",
            });
        } catch (notiErr) {
            console.error("In-app notification save failed:", notiErr.message);
        }

        const responseData = farmer.toObject();
        delete responseData.password;

        res.status(201).json({
            success: true,
            message: "Farmer registered successfully",
            // Signing up signs you in, so the app does not have to log in again.
            token: signToken(farmer, "farmer"),
            data: responseData,
        });
    } catch (err) {
        console.error("Register Error:", err);
        res.status(500).json({
            success: false,
            message: err.message,
        });
    }
};


exports.login = async (req, res) => {
    try {
        const { email, password } = req.body;

        const farmer = await Farmer.findOne({ email });
        if (!farmer) {
            return res.status(400).json({
                success: false,
                message: "Invalid email",
            });
        }

        // Check if account is marked for deletion (pending or already deleted)
        if (farmer.deletionStatus === "pending_deletion" || farmer.deletionStatus === "deleted") {
            return res.status(403).json({
                success: false,
                message: "Your account has been marked for deletion and is no longer active. Please contact support if this is a mistake.",
                code: "ACCOUNT_PENDING_DELETION"
            });
        }

        const isMatch = await bcrypt.compare(password, farmer.password);
        if (!isMatch) {
            return res.status(400).json({
                success: false,
                message: "Invalid password",
            });
        }

        const responseData = farmer.toObject();
        delete responseData.password;

        res.status(200).json({
            success: true,
            message: "Login successful",
            token: signToken(farmer, "farmer"),
            data: responseData,
        });
    } catch (err) {
        console.error("Login Error:", err);
        res.status(500).json({
            success: false,
            message: "Login failed",
        });
    }
};

exports.sendLoginOtp = async (req, res) => {
    try {
        const { mobileNumber } = req.body;

        if (!mobileNumber) {
            return res.status(400).json({
                success: false,
                message: "Mobile number is required",
            });
        }

        const farmer = await Farmer.findOne({ mobileNumber });
        if (!farmer) {
            return res.status(404).json({
                success: false,
                message: "Mobile number not registered",
            });
        }

        const otp = Math.floor(1000 + Math.random() * 9000).toString();

        await Otp.deleteMany({ mobileNumber });

        await Otp.create({
            mobileNumber,
            otp,
            expiresAt: new Date(Date.now() + 10 * 60 * 1000),
        });

        await sendOtpSms(mobileNumber, otp, "farmer");

        res.status(200).json({
            success: true,
            message: "OTP sent for login",
            otpAutoFillMode: sendOtpSms.getOtpAutoFillMode(),
        });

    } catch (error) {
        console.error("Login OTP Error:", error);
        res.status(500).json({
            success: false,
            message: "Failed to send OTP",
        });
    }
};

exports.verifyOtpAndLogin = async (req, res) => {
    try {
        const { mobileNumber, otp } = req.body;

        if (!mobileNumber || !otp) {
            return res.status(400).json({
                success: false,
                message: "Mobile number and OTP are required",
            });
        }

        const otpRecord = await Otp.findOne({ mobileNumber, otp });

        if (!otpRecord) {
            return res.status(400).json({
                success: false,
                message: "Invalid OTP",
            });
        }

        if (otpRecord.expiresAt < new Date()) {
            await Otp.deleteOne({ _id: otpRecord._id });
            return res.status(400).json({
                success: false,
                message: "OTP expired",
            });
        }

        await Otp.deleteOne({ _id: otpRecord._id });

        const farmer = await Farmer.findOne({ mobileNumber }).select("-password");

        // Check if account is marked for deletion (pending or already deleted)
        if (farmer && (farmer.deletionStatus === "pending_deletion" || farmer.deletionStatus === "deleted")) {
            return res.status(403).json({
                success: false,
                message: "Your account has been marked for deletion and is no longer active. Please contact support if this is a mistake.",
                code: "ACCOUNT_PENDING_DELETION"
            });
        }

        res.status(200).json({
            success: true,
            message: "Login successful",
            token: farmer ? signToken(farmer, "farmer") : null,
            data: farmer,
        });

    } catch (error) {
        console.error("Verify OTP Login Error:", error);
        res.status(500).json({
            success: false,
            message: "Login failed",
        });
    }
};


exports.edit = async (req, res) => {
    try {
        const { id } = req.params;
        const files = req.files || {};

        const farmer = await Farmer.findById(id);
        if (!farmer) {
            return res.status(404).json({
                success: false,
                message: "Farmer not found",
            });
        }

        Object.assign(farmer, req.body);

        // Parse profileData if it's a JSON string
        if (req.body.profileData && typeof req.body.profileData === 'string') {
            try {
                farmer.profileData = JSON.parse(req.body.profileData);
            } catch (e) {
                console.log('Failed to parse profileData:', e);
            }
        }

        if (files.aadhaarFront?.[0]) farmer.aadhaarFront = files.aadhaarFront[0].path;
        if (files.aadhaarBack?.[0]) farmer.aadhaarBack = files.aadhaarBack[0].path;
        if (files.panImage?.[0]) farmer.panImage = files.panImage[0].path;
        if (files.gstImage?.[0]) farmer.gstImage = files.gstImage[0].path;
        if (files.registrationDocs?.length) {
            farmer.registrationDocs = files.registrationDocs.map((f) => f.path);
        }

        await farmer.save();

        const responseData = farmer.toObject();
        delete responseData.password;

        res.json({
            success: true,
            message: "Farmer updated successfully",
            data: responseData,
        });
    } catch (err) {
        console.error("Edit Error:", err);
        res.status(400).json({
            success: false,
            message: err.message,
        });
    }
};


exports.updateProfile = async (req, res) => {
    try {
        const { id } = req.params;
        const { profileData } = req.body;

        const farmer = await Farmer.findById(id);
        if (!farmer) {
            return res.status(404).json({
                success: false,
                message: "Farmer not found",
            });
        }

        // Parse profileData if it's a JSON string
        if (profileData && typeof profileData === 'string') {
            try {
                farmer.profileData = JSON.parse(profileData);
            } catch (e) {
                console.log('Failed to parse profileData:', e);
                return res.status(400).json({
                    success: false,
                    message: "Invalid profileData JSON",
                });
            }
        } else if (profileData && typeof profileData === 'object') {
            farmer.profileData = profileData;
        }

        await farmer.save();

        const responseData = farmer.toObject();
        delete responseData.password;

        res.json({
            success: true,
            message: "Profile updated successfully",
            data: responseData,
        });
    } catch (err) {
        console.error("Profile Update Error:", err);
        res.status(400).json({
            success: false,
            message: err.message,
        });
    }
};


exports.getAll = async (req, res) => {
    try {
        const farmers = await Farmer.find().select("-password");
        res.json({
            success: true,
            data: farmers,
        });
    } catch (err) {
        res.status(500).json({
            success: false,
            message: "Failed to fetch farmers",
        });
    }
};


exports.getById = async (req, res) => {
    try {
        const farmer = await Farmer.findById(req.params.id).select("-password");
        if (!farmer) {
            return res.status(404).json({
                success: false,
                message: "Farmer not found",
            });
        }

        res.json({
            success: true,
            data: farmer,
        });
    } catch (err) {
        res.status(500).json({
            success: false,
            message: "Failed to fetch farmer",
        });
    }
};

exports.delete = async (req, res) => {
    try {
        const farmer = await Farmer.findByIdAndDelete(req.params.id);
        if (!farmer) {
            return res.status(404).json({
                success: false,
                message: "Farmer not found",
            });
        }

        res.json({
            success: true,
            message: "Farmer deleted successfully",
        });
    } catch (err) {
        res.status(500).json({
            success: false,
            message: "Failed to delete farmer",
        });
    }
};

// exports.updateStatus = async (req, res) => {
//     try {
//         const { id } = req.params;

//         const farmer = await Farmer.findById(id);
//         if (!farmer) {
//             return res.status(404).json({
//                 success: false,
//                 message: "Farmer not found",
//             });
//         }

//         farmer.status = farmer.status === "Active" ? "Inactive" : "Active";
//         await farmer.save();

//         try {
//             if (farmer.fcmToken) {
//                 const title =
//                     farmer.status === "Active"
//                         ? "Account Approved ✅"
//                         : "Account Deactivated ❌";

//                 const body =
//                     farmer.status === "Active"
//                         ? "Admin approved your account. You can start using the app."
//                         : "Your account has been deactivated by admin. Please contact support.";

//                 await sendPushNotification(
//                     farmer.fcmToken,
//                     title,
//                     body
//                 );
//             }
//         } catch (pushErr) {
//             console.error("Push notification failed:", pushErr.message);
//         }

//             try {
//             await InAppNotification.create({
//                 userId: String(trader._id), // schema type is String
//                 notificationType: "TRADER_STATUS_TOGGLED",
//                 thumbnailTitle: "Trader status updated",
//                 notifyTo: "admin",
//                 message: `Trader ${trader.name || ""} status changed to ${trader.status}.`,
//                 metaData: {
//                     traderId: String(trader._id),
//                     status: trader.status,
//                 },
//                 status: "unread",
//             });
//         } catch (notiErr) {
//             console.error("In-app notification save failed:", notiErr.message);
//         }

//         const responseData = farmer.toObject();
//         delete responseData.password;
//         console.log("responseData", responseData)

//         return res.json({
//             success: true,
//             message: `Farmer status updated to ${farmer.status}`,
//             data: responseData,
//         });
//     } catch (err) {
//         console.error("Toggle Status Error:", err);
//         return res.status(500).json({
//             success: false,
//             message: "Failed to update status",
//         });
//     }
// };

exports.updateStatus = async (req, res) => {
    try {
        const { id } = req.params;
        console.log("🔄 updateStatus - Starting for farmer ID:", id);

        const farmer = await Farmer.findById(id);
        if (!farmer) {
            console.log("❌ updateStatus - Farmer not found:", id);
            return res.status(404).json({
                success: false,
                message: "Farmer not found",
            });
        }

        console.log("✅ updateStatus - Farmer found, current status:", farmer.status);
        farmer.status = farmer.status === "Active" ? "Inactive" : "Active";
        console.log("🔄 updateStatus - New status:", farmer.status);

        try {
            await farmer.save();
            console.log("✅ updateStatus - Farmer saved successfully");
        } catch (saveErr) {
            console.error("❌ updateStatus - Save error:", saveErr.message);
            throw saveErr;
        }

        try {
            if (farmer.fcmToken) {
                const title =
                    farmer.status === "Active"
                        ? "Account Approved ✅"
                        : "Account Deactivated ❌";

                const body =
                    farmer.status === "Active"
                        ? "Admin approved your account. You can start using the app."
                        : "Your account has been deactivated by admin. Please contact support.";

                await sendPushNotification(farmer.fcmToken, title, body, { notificationType: "ACCOUNT_STATUS_UPDATED", status: farmer.status });
            }
        } catch (pushErr) {
            console.error("Push notification failed:", pushErr.message);
        }

        try {
            await InAppNotification.create({
                userId: String(farmer._id),
                notificationType: "FARMER_STATUS_TOGGLED",
                thumbnailTitle: "Farmer status updated",
                notifyTo: "admin",
                message: `Farmer ${farmer.name || ""} status changed to ${farmer.status}.`,
                metaData: {
                    farmerId: String(farmer._id),
                    status: farmer.status,
                },
                status: "unread",
            });
        } catch (notiErr) {
            console.error("In-app notification save failed:", notiErr.message);
        }



        const responseData = farmer.toObject();
        delete responseData.password;

        return res.json({
            success: true,
            message: `Farmer status updated to ${farmer.status}`,
            data: responseData,
        });
    } catch (err) {
        console.error("Toggle Status Error:", {
            message: err.message,
            code: err.code,
            name: err.name,
            stack: err.stack,
            farmerId: req.params.id
        });
        return res.status(500).json({
            success: false,
            message: "Failed to update status",
            error: process.env.NODE_ENV === 'development' ? err.message : undefined
        });
    }
};


exports.changePassword = async (req, res) => {
    try {
        const { userId, oldPassword, newPassword } = req.body;

        if (!userId || !oldPassword || !newPassword) {
            return res.status(400).json({
                success: false,
                message: "User ID, old password and new password are required",
            });
        }


        const farmer = await Farmer.findById(userId);
        if (!farmer) {
            return res.status(404).json({
                success: false,
                message: "User not found",
            });
        }

        const isMatch = await bcrypt.compare(oldPassword, farmer.password);
        if (!isMatch) {
            return res.status(400).json({
                success: false,
                message: "Old password is incorrect",
            });
        }

        const hashedNewPassword = await bcrypt.hash(newPassword, 10);

        farmer.password = hashedNewPassword;
        await farmer.save();

        res.status(200).json({
            success: true,
            message: "Password changed successfully",
        });

    } catch (error) {
        console.error("Change Password Error:", error);
        res.status(500).json({
            success: false,
            message: "Failed to change password",
        });
    }
};


exports.saveFcmToken = async (req, res) => {
    try {
        const { userId, fcmToken } = req.body;

        if (!userId || !fcmToken) {
            return res.status(400).json({
                success: false,
                message: "User ID and FCM token are required",
            });
        }

        const farmer = await Farmer.findByIdAndUpdate(
            userId,
            { fcmToken },
            { new: true }
        );

        if (!farmer) {
            return res.status(404).json({
                success: false,
                message: "Farmer not found",
            });
        }

        res.status(200).json({
            success: true,
            message: "FCM token saved successfully",
        });
    } catch (error) {
        console.error("Save FCM Token Error:", error);
        res.status(500).json({
            success: false,
            message: "Failed to save FCM token",
        });
    }
};

exports.forgotPasswordSendOtp = async (req, res) => {
    try {
        const email = String(req.body?.email || "").trim().toLowerCase();
        if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i.test(email)) {
            return res.status(400).json({ success: false, message: "Enter a valid email address" });
        }

        const farmer = await Farmer.findOne({ email });
        if (!farmer) {
            return res.status(404).json({ success: false, message: "Email not registered" });
        }

        const EmailOtp = require("../Modal/EmailOtp");
        await EmailOtp.deleteMany({ email, userType: "farmer" });

        const otp = String(Math.floor(100000 + Math.random() * 900000));
        await EmailOtp.create({
            email,
            otp,
            userType: "farmer",
            expiresAt: new Date(Date.now() + 10 * 60 * 1000),
        });

        const sendEmail = require("../utils/sendEmail");
        await sendEmail({
            to: email,
            subject: "Indian Coffee Mart — Password Reset OTP",
            html: `
                <div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:24px;background:#FDF6EE;border-radius:12px">
                    <h2 style="color:#3E2723;margin-bottom:8px">Password Reset</h2>
                    <p style="color:#5D4037;margin-bottom:20px">Use the OTP below to reset your password. Valid for <b>10 minutes</b>.</p>
                    <div style="background:#3E2723;color:#fff;font-size:32px;letter-spacing:8px;text-align:center;padding:20px;border-radius:10px;font-weight:bold">
                        ${otp}
                    </div>
                    <p style="color:#8D6E63;margin-top:20px;font-size:13px">If you did not request this, please ignore this email.</p>
                </div>
            `,
        });

        return res.json({ success: true, message: "OTP sent to your email" });
    } catch (err) {
        console.error("forgotPasswordSendOtp error:", err);
        return res.status(500).json({ success: false, message: "Failed to send OTP" });
    }
};

exports.forgotPasswordReset = async (req, res) => {
    try {
        const email = String(req.body?.email || "").trim().toLowerCase();
        const otp = String(req.body?.otp || "").trim();
        const newPassword = String(req.body?.newPassword || "");

        if (!email || !otp || !newPassword) {
            return res.status(400).json({ success: false, message: "Email, OTP and new password are required" });
        }
        if (newPassword.length < 6) {
            return res.status(400).json({ success: false, message: "Password must be at least 6 characters" });
        }

        const EmailOtp = require("../Modal/EmailOtp");
        const record = await EmailOtp.findOne({ email, userType: "farmer" });

        if (!record) {
            return res.status(400).json({ success: false, message: "OTP expired or not found. Please request a new one." });
        }
        if (record.expiresAt < new Date()) {
            await EmailOtp.deleteOne({ _id: record._id });
            return res.status(400).json({ success: false, message: "OTP has expired. Please request a new one." });
        }
        if (record.otp !== otp) {
            return res.status(400).json({ success: false, message: "Invalid OTP. Please try again." });
        }

        const farmer = await Farmer.findOne({ email });
        if (!farmer) {
            return res.status(404).json({ success: false, message: "User not found" });
        }

        farmer.password = await bcrypt.hash(newPassword, 10);
        await farmer.save();
        await EmailOtp.deleteOne({ _id: record._id });

        return res.json({ success: true, message: "Password reset successfully" });
    } catch (err) {
        console.error("forgotPasswordReset error:", err);
        return res.status(500).json({ success: false, message: "Failed to reset password" });
    }
};

exports.deleteAccount = async (req, res) => {
    try {
        const { userId, reason } = req.body;
        if (!userId) {
            return res.status(400).json({ success: false, message: "userId is required" });
        }

        const farmer = await Farmer.findById(userId);
        if (!farmer) {
            return res.status(404).json({ success: false, message: "Account not found" });
        }

        // Check if deletion is already requested
        if (farmer.deletionStatus === "pending_deletion") {
            return res.status(400).json({ success: false, message: "Deletion request already pending" });
        }

        // Mark account for deletion instead of deleting immediately
        await Farmer.findByIdAndUpdate(userId, {
            deletionRequested: true,
            deletionRequestedAt: new Date(),
            deletionStatus: "pending_deletion"
        });

        // Create deletion request for admin
        const AccountDeletionRequest = require("../Modal/AccountDeletionRequest");
        await AccountDeletionRequest.create({
            userId: userId,
            userType: "farmer",
            userEmail: farmer.email,
            userName: farmer.firstName || farmer.businessName || "User",
            reason: reason || "User requested account deletion",
            status: "pending"
        });

        res.json({
            success: true,
            message: "Account deletion request submitted. Your account has been deactivated. Admin will review your request and permanently delete your account."
        });
    } catch (err) {
        console.error("Delete Account Error:", err);
        res.status(500).json({ success: false, message: "Failed to process deletion request" });
    }
};

exports.clearDocument = async (req, res) => {
    try {
        const { id } = req.params;
        const { field } = req.body;
        const allowed = ["aadhaarFront", "aadhaarBack", "panImage", "gstImage"];
        if (!allowed.includes(field)) {
            return res.status(400).json({ success: false, message: "Invalid field" });
        }
        const farmer = await Farmer.findByIdAndUpdate(id, { [field]: null }, { new: true }).lean();
        if (!farmer) return res.status(404).json({ success: false, message: "Farmer not found" });
        const data = { ...farmer };
        delete data.password;
        res.json({ success: true, data });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

exports.updateProfilePhoto = async (req, res) => {
    try {
        const { id } = req.params;
        if (!req.file || !req.file.path) {
            return res.status(400).json({ success: false, message: "No image uploaded" });
        }

        const farmer = await Farmer.findByIdAndUpdate(
            id,
            { profileImage: req.file.path },
            { new: true }
        ).lean();

        if (!farmer) {
            return res.status(404).json({ success: false, message: "Farmer not found" });
        }

        const responseData = { ...farmer };
        delete responseData.password;
        res.json({ success: true, data: responseData });
    } catch (err) {
        console.error("Update profile photo error:", err);
        res.status(500).json({ success: false, message: err.message });
    }
};

exports.deleteProfilePhoto = async (req, res) => {
    try {
        const { id } = req.params;
        const farmer = await Farmer.findByIdAndUpdate(
            id,
            { profileImage: "" },
            { new: true }
        ).lean();
        if (!farmer) return res.status(404).json({ success: false, message: "Farmer not found" });
        const responseData = { ...farmer };
        delete responseData.password;
        res.json({ success: true, data: responseData });
    } catch (err) {
        console.error("Delete profile photo error:", err);
        res.status(500).json({ success: false, message: err.message });
    }
};
