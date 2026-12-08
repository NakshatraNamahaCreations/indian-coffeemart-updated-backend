// import axios from "axios";

// const SMS_CONFIG = {
//     apiId: "APIvE2tGxUn147979",
//     apiPassword: "uIbEUcnj",
//     sender: "ICMPRT",
// };

// export const sendOtpSms = async (mobile, otp) => {
//     try {
//         if (!mobile) {
//             throw new Error("Mobile number is required");
//         }

//         const message = `Your OTP for Indian Coffee Mart login is {#var#}. Please do not share this OTP with anyone for security reasons. This OTP is valid for 10 minutes. -ICMPRT`;

//         const url = "https://bulksmsplans.com/api/verify";

//         const response = await axios.get(url, {
//             params: {
//                 api_id: SMS_CONFIG.apiId,
//                 api_password: SMS_CONFIG.apiPassword,
//                 sms_type: "Transactional",
//                 sms_encoding: "text",
//                 sender: SMS_CONFIG.sender,
//                 number: mobile,
//                 message: message,
//                 var1: otp || "1245",
//             },
//             timeout: 10000,
//         });

//         return response.data;
//     } catch (error) {
//         console.error(
//             "SMS sending failed:",
//             error?.response?.data || error.message
//         );
//         throw new Error("Failed to send OTP SMS");
//     }
// };


const axios = require("axios");

const SMS_CONFIG = {
    apiId: "APIvE2tGxUn147979",
    apiPassword: "uIbEUcnj",
    sender: "ICMPRT",
    entityId: "1001456034087019312",

    // Template WITHOUT trailing hash — app must use SMS User Consent ("Allow" dialog)
    dltTemplateId: "1077319270099525833",

    // Template WITH trailing {#var#} for the app hash — enables fully automatic
    // SMS Retriever autofill. Fill in once Airtel DLT + bulksmsplans approve it.
    dltTemplateIdWithHash: "",
};

// SMS Retriever hashes — SHA256(package + " " + cert) -> first 9 bytes -> base64 -> 11 chars
const APP_HASHES = {
    farmer: "YrOsCRp2XYh",       // release build
    trader: "leOu1u7mp/5",       // release build
    farmer_debug: "F5taJJ9YZBP", // debug build (local testing)
    trader_debug: "xmd3PTkAjEW", // debug build (local testing)
};

// "retriever" = SMS carries the app hash, Android fills the OTP with no user action.
// "consent"   = no hash, Android shows an "Allow" dialog the user must tap.
const getOtpAutoFillMode = () =>
    SMS_CONFIG.dltTemplateIdWithHash ? "retriever" : "consent";

const sendOtpSms = async (mobile, otp, appType = "farmer") => {
    try {
        if (!mobile) {
            throw new Error("Mobile number is required");
        }

        const mode = getOtpAutoFillMode();
        const base = `<#> Your OTP to log in to Indian Coffee Mart is ${otp}. Valid for 10 minutes. Do not share this OTP with anyone.`;

        const isDev = process.env.NODE_ENV === "development";
        const hash = APP_HASHES[isDev ? `${appType}_debug` : appType] || APP_HASHES.farmer;

        const useHash = mode === "retriever";
        const message = useHash ? `${base} ${hash}` : base;
        const templateId = useHash
            ? SMS_CONFIG.dltTemplateIdWithHash
            : SMS_CONFIG.dltTemplateId;

        const url = "https://bulksmsplans.com/api/verify";

        const params = {
            api_id: SMS_CONFIG.apiId,
            api_password: SMS_CONFIG.apiPassword,
            sms_type: "Transactional",
            sms_encoding: "text",
            sender: SMS_CONFIG.sender,
            number: mobile,
            message,
            var1: otp,
            ...(useHash && { var2: hash }),
            template_id: templateId,
            ...(SMS_CONFIG.entityId && { entity_id: SMS_CONFIG.entityId }),
        };

        console.log("[OTP SMS] Sending to:", mobile, "| mode:", mode, "| app:", appType);
        console.log("[OTP SMS] Message:", message);
        console.log("[OTP SMS] Template ID:", templateId);

        const response = await axios.get(url, { params, timeout: 10000 });

        console.log("[OTP SMS] API Response:", JSON.stringify(response.data));

        return response.data;
    } catch (error) {
        console.error("[OTP SMS] Failed:", error?.response?.data || error.message);
        console.error("[OTP SMS] Full error:", JSON.stringify(error?.response?.data));
        throw new Error("Failed to send OTP SMS");
    }
};

module.exports = sendOtpSms;
module.exports.getOtpAutoFillMode = getOtpAutoFillMode;
