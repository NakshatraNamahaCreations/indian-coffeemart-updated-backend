const mongoose = require("mongoose");

// Farmer user type constants (5 types)
const FARMER_USER_TYPES = [
    'coffee_grower',
    'fpo_company',
    'trader_company',
    'curer_company',
    'other_individual',
];

const farmerSchema = new mongoose.Schema({
    userType: {
        type: String,
        enum: FARMER_USER_TYPES,
        default: 'coffee_grower',
    },

    email: { type: String, },
    password: { type: String },
    mobileNumber: { type: String, required: true },

    country: { type: String, default: "India" },
    state: { type: String, required: true },
    district: { type: String, required: true },
    townVillage: { type: String, required: true },
    pincode: { type: String, required: true },
    address: { type: String, required: true },

    termsAccepted: { type: Boolean, required: true },

    // Individual
    firstName: String,
    lastName: String,
    aadhaarFront: String,
    aadhaarBack: String,

    // Company
    businessName: String,
    panNumber: String,
    gstNumber: String,
    panImage: String,
    gstImage: String,
    registrationDocs: [String],
    gstVerifiedData: {
        businessName: String,
        legalName: String,
        pan: String,
        address: String,
        entityType: String,
        registrationType: String,
        status: String,
    },

    bidLimit: { type: Number, default: 0 },

    // Subscription tracking
    currentPlanId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Plan",
        default: null,
    },
    currentPlanName: {
        type: String,
        default: null,
    },
    planDurationDays: {
        type: Number,
        default: null,
    },
    subscriptionStartDate: {
        type: Date,
        default: null,
    },
    subscriptionEndDate: {
        type: Date,
        default: null,
    },

    status: { type: String, default: "Inactive" },
    fcmToken: {
        type: String,
        default: null
    },

    // Extended profile data for specific userTypes
    profileData: { type: mongoose.Schema.Types.Mixed, default: {} },

    // Account deletion fields
    deletionRequested: { type: Boolean, default: false },
    deletionRequestedAt: Date,
    deletionStatus: {
        type: String,
        enum: ["active", "pending_deletion", "deleted"],
        default: "active"
    },

    // Aadhaar DigiLocker verification
    aadhaarVerified: { type: Boolean, default: false },
    aadhaarVerifiedAt: Date,
    aadhaarName: String,
    aadhaarDob: String,
    aadhaarGender: String,
    aadhaarAddress: String,
    aadhaarDistrict: String,
    aadhaarState: String,
    aadhaarPincode: String,
    aadhaarPhoto: String,
    aadhaarNumber: String,

    profileImage: String,
}, { timestamps: true });

const Farmer = mongoose.model("Farmer", farmerSchema);

// Drop legacy unique index on email — email is optional, multiple null values cause E11000
Farmer.collection.dropIndex("email_1").catch(() => {});

module.exports = Farmer;
