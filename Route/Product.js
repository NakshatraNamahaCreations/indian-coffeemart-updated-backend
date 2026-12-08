const express = require("express");
const router = express.Router();
const { createProductUploader, cloudinary } = require("../utils/cloudinaryConfig");
const controller = require("../Controller/Product");

const upload = createProductUploader("indian_coffee/products");

const uploadImagesAndVideo = upload.fields([
    { name: "productImages", maxCount: 7 },
    { name: "productvideofile", maxCount: 1 },
    { name: "productFile", maxCount: 1 },
]);

const uploadSingleProductFile = upload.single("productFile");
const uploadSingleSoldFile = upload.single("soldFile");
const uploadVideoOnly = upload.single("productvideofile");

// Separate video upload — client uploads video first, gets URL, then submits product form without the file
router.post("/upload-video", uploadVideoOnly, (req, res) => {
    const url = req.file?.path;
    if (!url) return res.status(400).json({ success: false, message: "No video received" });
    res.json({ success: true, url });
});

// Returns a signed token for direct image upload to Cloudinary (bypasses nginx)
router.get("/image-upload-signature", (req, res) => {
    try {
        const timestamp = Math.round(Date.now() / 1000);
        const folder = req.query.folder || "indian_coffee/kyc";
        const paramsToSign = { folder, timestamp };
        const apiSecret = process.env.CLOUDINARY_API_SECRET || "v0MrhN3XP7BPoWIRIP1dN7ilpRI";
        const signature = cloudinary.utils.api_sign_request(paramsToSign, apiSecret);
        const cfg = cloudinary.config();
        res.json({ success: true, signature, timestamp, cloud_name: cfg.cloud_name, api_key: cfg.api_key, folder });
    } catch (err) {
        console.error("image-upload-signature error:", err);
        res.status(500).json({ success: false, message: "Failed to generate signature" });
    }
});

// Returns a short-lived signed upload token so the app can upload video DIRECTLY to Cloudinary
// (bypasses nginx entirely — no size limit from the backend side)
router.get("/video-upload-signature", (req, res) => {
    try {
        const timestamp = Math.round(Date.now() / 1000);
        const folder = "indian_coffee/products";
        const paramsToSign = { folder, timestamp };
        const apiSecret = process.env.CLOUDINARY_API_SECRET || "v0MrhN3XP7BPoWIRIP1dN7ilpRI";
        const signature = cloudinary.utils.api_sign_request(paramsToSign, apiSecret);
        const cfg = cloudinary.config();
        res.json({
            success: true,
            signature,
            timestamp,
            cloud_name: cfg.cloud_name,
            api_key: cfg.api_key,
            folder,
        });
    } catch (err) {
        console.error("video-upload-signature error:", err);
        res.status(500).json({ success: false, message: "Failed to generate upload signature" });
    }
});

router.post("/createproduct", uploadImagesAndVideo, controller.createProduct);
router.get("/getallproducts", controller.getAllProducts);
router.put("/updateproduct/:id", uploadImagesAndVideo, controller.updateProduct);
router.delete("/deleteproduct/:id", controller.deleteProduct);
router.get("/getbyid/:id", controller.getProductById);
router.put("/updateproductstatus/:id", controller.updateProductStatus);
router.get("/getactiveproducts", controller.getActiveProducts);
router.get("/getinactiveproducts", controller.getInactiveProducts);
router.get("/product/subcategory/:subcategoryId", controller.getProductsBySubcategory);
router.get("/product/subsubcategory/:subsubcategoryId", controller.getProductsBySubSubcategory);
router.post("/lock-after-payment", controller.lockProductAfterPayment);
router.get("/lock/:productId", controller.getProductLockStatus);
router.get("/products/vendor/:vendorId", controller.getProductsByVendor);
router.get("/products/vendoractive/:vendorId", controller.getProductsByVendordata);
router.get("/products/search", controller.searchProducts);
router.get("/featured", controller.getFeaturedProducts);
router.put("/:id/featured-toggle", controller.toggleFeatureProduct);
router.post("/:id/feature", controller.featureProduct);
router.put("/:id/upload-product-file", uploadSingleProductFile, controller.uploadProductFile);
router.put("/:id/upload-sold-file", uploadSingleSoldFile, controller.uploadSoldFile);
router.put("/:id/clear-file", controller.clearProductFile);
router.put("/bid/active", controller.updateProductBidActive);
router.put("/selling/update", controller.updateSellingDetails);

module.exports = router;
