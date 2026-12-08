const axios = require("axios");
const Farmer = require("../Modal/Farmer");
const Trader = require("../Modal/Trader");
const { cloudinary } = require("../utils/cloudinaryConfig");

const MEON_BASE = "https://digilocker.meon.co.in";
const MEON_COMPANY_ID = "67542";
const MEON_SECRET_TOKEN = "nNzyklUpR5hx9YmbsWnIg36wRE6DSl4U";
const MEON_COMPANY_NAME = "indian";
const BACKEND_URL = "https://api.indiancoffeemart.com";

async function getMeonToken() {
    const res = await axios.post(`${MEON_BASE}/get_access_token`, {
        company_id: MEON_COMPANY_ID,
        secret_token: MEON_SECRET_TOKEN,
        company_name: MEON_COMPANY_NAME,
    });
    return res.data.client_token;
}

function parseAadhaarXml(xmlString) {
    try {
        console.log("[Aadhaar XML preview]", xmlString.substring(0, 600));

        const poi = (xmlString.match(/<Poi[^>]+>/) || [""])[0];
        const poa = (xmlString.match(/<Poa[^>]+>/) || [""])[0];
        const pht = (xmlString.match(/<Pht>([^<]+)<\/Pht>/) || [null, ""])[1];

        const attr = (tag, key) => (tag.match(new RegExp(`${key}="([^"]+)"`)) || [null, ""])[1];

        const name = attr(poi, "name");
        const dob = attr(poi, "dob");
        const gender = attr(poi, "gender");
        const district = attr(poa, "dist");
        const state = attr(poa, "state");
        const pincode = attr(poa, "pc");
        const house = attr(poa, "house");
        const street = attr(poa, "street");
        const lm = attr(poa, "lm");
        const vtc = attr(poa, "vtc");
        const address = [house, street, lm, vtc, district, state, pincode].filter(Boolean).join(", ");

        // Try uid from multiple possible locations
        const uidTag = (xmlString.match(/<UidData[^>]+>/) || [""])[0];
        const rootTag = (xmlString.match(/<OfflinePaperlessKyc[^>]+>/) || [""])[0];
        const kycTag = (xmlString.match(/<KycRes[^>]+>/) || [""])[0];
        const anyUid = (xmlString.match(/\buid="([^"]+)"/) || [null, ""])[1];
        const aadhaarNumber = attr(uidTag, "uid") || attr(rootTag, "uid") || attr(kycTag, "uid") || anyUid || "";

        console.log("[Aadhaar parsed] name:", name, "| aadhaarNumber:", aadhaarNumber);

        return { name, dob, gender, district, state, pincode, address, photo: pht, aadhaarNumber };
    } catch (e) {
        console.error("[Aadhaar parse error]", e.message);
        return {};
    }
}

// Step 1: Generate DigiLocker URL
exports.generateUrl = async (req, res) => {
    try {
        const { userId, userType } = req.body;
        if (!userId || !userType) return res.status(400).json({ success: false, message: "userId and userType required" });

        const clientToken = await getMeonToken();

        const redirectUrl = `${BACKEND_URL}/api/aadhaar/callback?userId=${userId}&userType=${userType}`;

        const digiRes = await axios.post(`${MEON_BASE}/digi_url`, {
            client_token: clientToken,
            company_name: MEON_COMPANY_NAME,
            documents: "aadhar",
            other_documents: [],
            redirect_url: redirectUrl,
        });

        const digiUrl = digiRes.data.url;
        const state = digiUrl.split("/redirect/digilocker/")[1] || "";

        return res.json({ success: true, digilockerUrl: digiUrl, state });
    } catch (err) {
        console.error("generateUrl error:", err.message);
        return res.status(500).json({ success: false, message: err.message });
    }
};

// Step 2: Callback from DigiLocker — auto fetch + save
exports.callback = async (req, res) => {
    try {
        const { userId, userType, state } = req.query;

        if (!state) return res.send("<h2 style='font-family:sans-serif;text-align:center;margin-top:80px;color:green;'>✅ Verified! Return to the app.</h2>");

        // Signup flow — just show success page, data is fetched separately via get-data-only
        if (!userId || userId === "signup") {
            return res.send(`<h2 style="font-family:sans-serif;text-align:center;margin-top:80px;color:green;">✅ Aadhaar Verified! Return to the app to continue.</h2>`);
        }

        await new Promise(r => setTimeout(r, 2000));

        const xmlUrl = `${MEON_BASE}/static/userData/${state}/AADHAR.xml`;
        const xmlRes = await axios.get(xmlUrl);
        const aadhaarData = parseAadhaarXml(xmlRes.data);

        const updateData = {
            aadhaarVerified: true,
            aadhaarVerifiedAt: new Date(),
            aadhaarName: aadhaarData.name,
            aadhaarDob: aadhaarData.dob,
            aadhaarGender: aadhaarData.gender,
            aadhaarAddress: aadhaarData.address,
            aadhaarDistrict: aadhaarData.district,
            aadhaarState: aadhaarData.state,
            aadhaarPincode: aadhaarData.pincode,
            aadhaarPhoto: aadhaarData.photo,
            aadhaarNumber: aadhaarData.aadhaarNumber,
        };

        const Model = userType === "farmer" ? Farmer : Trader;
        await Model.findByIdAndUpdate(userId, { $set: updateData });

        return res.send(`<h2 style="font-family:sans-serif;text-align:center;margin-top:80px;color:green;">✅ Aadhaar Verified! Return to the app.</h2>`);
    } catch (err) {
        console.error("callback error:", err.message);
        return res.send(`<h2 style="font-family:sans-serif;text-align:center;margin-top:80px;color:red;">❌ Verification failed. Try again.</h2>`);
    }
};

// Step 3: Manually fetch data by state (app calls this after user returns)
exports.fetchData = async (req, res) => {
    try {
        const { state, userId, userType } = req.body;
        if (!state || !userId || !userType) return res.status(400).json({ success: false, message: "state, userId, userType required" });

        const xmlUrl = `${MEON_BASE}/static/userData/${state}/AADHAR.xml`;
        const xmlRes = await axios.get(xmlUrl);
        const aadhaarData = parseAadhaarXml(xmlRes.data);

        const updateData = {
            aadhaarVerified: true,
            aadhaarVerifiedAt: new Date(),
            aadhaarName: aadhaarData.name,
            aadhaarDob: aadhaarData.dob,
            aadhaarGender: aadhaarData.gender,
            aadhaarAddress: aadhaarData.address,
            aadhaarDistrict: aadhaarData.district,
            aadhaarState: aadhaarData.state,
            aadhaarPincode: aadhaarData.pincode,
            aadhaarPhoto: aadhaarData.photo,
            aadhaarNumber: aadhaarData.aadhaarNumber,
        };

        const Model = userType === "farmer" ? Farmer : Trader;
        await Model.findByIdAndUpdate(userId, { $set: updateData });

        return res.json({ success: true, data: { ...aadhaarData, photo: aadhaarData.photo ? "available" : "" } });
    } catch (err) {
        console.error("fetchData error:", err.message);
        return res.status(500).json({ success: false, message: err.message });
    }
};

// Fetch Aadhaar data by state — no DB save (for signup flow)
exports.getDataOnly = async (req, res) => {
    try {
        const { state } = req.body;
        if (!state) return res.status(400).json({ success: false, message: "state required" });

        const xmlUrl = `${MEON_BASE}/static/userData/${state}/AADHAR.xml`;
        const xmlRes = await axios.get(xmlUrl);
        const aadhaarData = parseAadhaarXml(xmlRes.data);

        let photoUrl = "";
        if (aadhaarData.photo) {
            try {
                const photoBuffer = Buffer.from(aadhaarData.photo, "base64");
                const result = await new Promise((resolve, reject) => {
                    cloudinary.uploader.upload_stream(
                        { folder: "indian_coffee/kyc", resource_type: "image", public_id: `aadhaar_photo_${Date.now()}` },
                        (err, r) => err ? reject(err) : resolve(r)
                    ).end(photoBuffer);
                });
                photoUrl = result.secure_url;
            } catch (photoErr) {
                console.error("Aadhaar photo upload error:", photoErr.message);
            }
        }

        return res.json({
            success: true,
            data: {
                name: aadhaarData.name,
                dob: aadhaarData.dob,
                gender: aadhaarData.gender,
                address: aadhaarData.address,
                district: aadhaarData.district,
                aadhaarState: aadhaarData.state,
                pincode: aadhaarData.pincode,
                aadhaarNumber: aadhaarData.aadhaarNumber,
                photoUrl,
            },
        });
    } catch (err) {
        console.error("getDataOnly error:", err.message);
        return res.status(500).json({ success: false, message: err.message });
    }
};

// Get verification status
exports.getStatus = async (req, res) => {
    try {
        const { userId, userType } = req.params;
        const Model = userType === "farmer" ? Farmer : Trader;
        const user = await Model.findById(userId).select("aadhaarVerified aadhaarName aadhaarDob aadhaarGender aadhaarDistrict aadhaarState aadhaarPincode aadhaarAddress aadhaarNumber");
        if (!user) return res.status(404).json({ success: false, message: "User not found" });

        return res.json({
            success: true,
            verified: user.aadhaarVerified || false,
            data: user.aadhaarVerified ? {
                name: user.aadhaarName,
                dob: user.aadhaarDob,
                gender: user.aadhaarGender,
                district: user.aadhaarDistrict,
                state: user.aadhaarState,
                pincode: user.aadhaarPincode,
                address: user.aadhaarAddress,
                aadhaarNumber: user.aadhaarNumber,
            } : null,
        });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};
