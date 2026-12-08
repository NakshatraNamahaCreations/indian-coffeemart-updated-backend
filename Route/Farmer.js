const express = require("express");
const router = express.Router();
const { createUploader } = require("../utils/cloudinaryConfig");
const farmerController = require("../Controller/Farmer");

// KYC docs can be images or PDFs — use "auto" to handle both
const upload = createUploader("indian_coffee/kyc", "auto");
const profilePhotoUpload = createUploader("indian_coffee/profiles", "image");

const uploadFields = upload.fields([
    { name: "aadhaarFront",     maxCount: 1 },
    { name: "aadhaarBack",      maxCount: 1 },
    { name: "panImage",         maxCount: 1 },
    { name: "gstImage",         maxCount: 1 },
    { name: "registrationDocs", maxCount: 5 },
]);

router.post("/registerfarmer", uploadFields, farmerController.register);
router.post("/loginfarmer", farmerController.login);
router.put("/updateprofile/:id", farmerController.updateProfile);
router.put("/editfarmer/:id", uploadFields, farmerController.edit);
router.get("/getallfarmer", farmerController.getAll);
router.get("/getfarmer/:id", farmerController.getById);
router.delete("/deletefarmer/:id", farmerController.delete);
router.put("/status/:id", farmerController.updateStatus);
router.post("/change-password", farmerController.changePassword);
router.post("/login/send-otp", farmerController.sendLoginOtp);
router.post("/login/verify-otp", farmerController.verifyOtpAndLogin);
router.post("/save-fcm-token", farmerController.saveFcmToken);
router.post("/delete-account", farmerController.deleteAccount);
router.post("/forgot-password/send-otp", farmerController.forgotPasswordSendOtp);
router.post("/forgot-password/reset", farmerController.forgotPasswordReset);
router.put("/update-profile-photo/:id", profilePhotoUpload.single("profileImage"), farmerController.updateProfilePhoto);
router.delete("/delete-profile-photo/:id", farmerController.deleteProfilePhoto);
router.put("/clear-document/:id", farmerController.clearDocument);

module.exports = router;
