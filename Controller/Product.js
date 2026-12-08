const Product = require("../Modal/Product");
const Category = require("../Modal/Category");
const Subcategory = require("../Modal/Subcategory");
const Subsubcategory = require("../Modal/Subsubcategory");
const WeightUnit = require("../Modal/Weightunit");
const Payment = require("../Modal/Payment");
const sendPushNotification = require("../utils/sendPushNotification");
const sendTraderPushnotification = require("../utilstrader/sendPushNotification");
const Trader = require("../Modal/Trader");
const Farmer = require("../Modal/Farmer");
const { default: mongoose } = require("mongoose");
const InAppNotification = require("../Modal/Notification");


// exports.createProduct = async (req, res) => {
//     try {
//         const {
//             productTitle,
//             categoryId,
//             subcategoryId,
//             subsubcategoryId,
//             weightUnitId,
//             quantity,
//             pricePerUnit,
//             advancePayment,
//             postHarvestProcess,
//             beanSize,
//             beanShape,
//             cropYear,
//             scaScore,
//             moisture,
//             maxDefects,
//             minDefects,
//             packagingForShipment,
//             minimumQuantity,
//             country,
//             state,
//             cityDistrict,
//             pincode,
//             talukVillage,
//             address,
//             availableDate,
//             agreeTermsAndCondition,
//             status,
//             weightUnit,
//             vendorName,
//             vendorId,
//             weightUnitName,
//             Certifications,
//             Cupping_Notes
//         } = req.body;

//         const normalizedStatus = String(status || "").toLowerCase() === "active" ? "Active" : "Inactive";

//         // ✅ MULTI FILE PATHS
//         const productImages =
//             (req.files || []).map((f) => String(f.path).replace(/\\/g, "/"));

//         const category = categoryId ? await Category.findById(categoryId) : null;
//         const subcategory = subcategoryId ? await Subcategory.findById(subcategoryId) : null;
//         const subsubcategory =
//             subsubcategoryId && String(subsubcategoryId).trim() !== ""
//                 ? await Subsubcategory.findById(subsubcategoryId)
//                 : null;

//         const qtyNum = Number(quantity);
//         const safeQty = Number.isFinite(qtyNum) && qtyNum > 0 ? qtyNum : 0;

//         const productData = {
//             productTitle,
//             categoryId,
//             categoryName: category?.Categoryname,
//             subcategoryId,
//             subcategoryName: subcategory?.subcategoryName,

//             subsubcategoryId: undefined,
//             subsubcategoryName: undefined,

//             weightUnitId,

//             weightUnit,
//             quantity: safeQty,
//             availableQuantity: safeQty,

//             pricePerUnit,
//             advancePayment,
//             postHarvestProcess,
//             beanSize,
//             beanShape,
//             cropYear,
//             scaScore,
//             moisture,
//             maxDefects,
//             minDefects,
//             packagingForShipment,
//             minimumQuantity,
//             country,
//             state,
//             cityDistrict,
//             pincode,
//             talukVillage,
//             address,
//             availableDate,
//             productImages,
//             agreeTermsAndCondition,
//             status: normalizedStatus,
//             vendorName,
//             vendorId,
//             weightUnitName,
//             Certifications,
//             Cupping_Notes
//         };

//         if (subsubcategoryId && String(subsubcategoryId).trim() !== "") {
//             productData.subsubcategoryId = subsubcategoryId;
//             productData.subsubcategoryName = subsubcategory?.subsubcategoryName;
//         } else {
//             delete productData.subsubcategoryId;
//             delete productData.subsubcategoryName;
//         }



//         const product = new Product(productData);
//         await product.save();

//         try {
//             const vName = vendorName || "Vendor";
//             const pTitle = productTitle || "New Product";

//             await InAppNotification.create({
//                 userId: "", // ✅ not empty now
//                 notificationType: "PRODUCT_CREATED",
//                 thumbnailTitle: "New product created",
//                 notifyTo: "admin",
//                 message: `${vName} created a product: ${pTitle} (Status: ${normalizedStatus}).`,
//                 metaData: {
//                     productId: String(product._id),
//                     vendorId: vendorId ? String(vendorId) : null,
//                     vendorName: vendorName || "",
//                     status: normalizedStatus,
//                     categoryId: categoryId ? String(categoryId) : null,
//                     subcategoryId: subcategoryId ? String(subcategoryId) : null,
//                 },
//                 status: "unread",
//             });
//         } catch (notiErr) {
//             console.error("In-app notification save failed:", notiErr.message);
//         }

//         return res.status(201).json({ success: true, data: product });
//     } catch (err) {
//         console.error("Create Product Error:", err);
//         return res.status(500).json({ success: false, message: err.message });
//     }
// };


exports.createProduct = async (req, res) => {
    try {
        const {
            productTitle,
            categoryId,
            subcategoryId,
            subsubcategoryId,
            weightUnitId,
            quantity,
            pricePerUnit,
            advancePayment,
            postHarvestProcess,
            beanSize,
            beanShape,
            cropYear,
            scaScore,
            moisture,
            maxDefects,
            minDefects,
            packagingForShipment,
            minimumQuantity,
            country,
            state,
            cityDistrict,
            pincode,
            talukVillage,
            address,
            availableDate,
            agreeTermsAndCondition,
            status,
            weightUnit,
            vendorName,
            vendorId,
            weightUnitName,
            Certifications,
            Cupping_Notes,
            altitude,
            altitudeType,
        } = req.body;

        const normalizedStatus =
            String(status || "").toLowerCase() === "active" ? "Active" : "Inactive";

        // With Cloudinary, file.path is the full CDN URL
        let productImages = (req.files?.productImages || []).map((file) => file.path);
        if (!productImages.length && req.body?.productImageUrls) {
            try { productImages = JSON.parse(req.body.productImageUrls); } catch {
                productImages = String(req.body.productImageUrls).split(",").filter(Boolean);
            }
        }

        const productvideofile = req.files?.productvideofile?.[0]?.path || req.body?.productVideoUrl || "";
        const productFile = req.files?.productFile?.[0]?.path || "";

        const category = categoryId ? await Category.findById(categoryId) : null;
        const subcategory = subcategoryId ? await Subcategory.findById(subcategoryId) : null;
        const subsubcategory =
            subsubcategoryId && String(subsubcategoryId).trim() !== ""
                ? await Subsubcategory.findById(subsubcategoryId)
                : null;

        const qtyNum = Number(quantity);
        const safeQty = Number.isFinite(qtyNum) && qtyNum > 0 ? qtyNum : 0;

        const productData = {
            productTitle,
            categoryId,
            categoryName: category?.Categoryname || "",
            subcategoryId,
            subcategoryName: subcategory?.subcategoryName || "",
            weightUnitId,
            weightUnit,
            quantity: safeQty,
            availableQuantity: safeQty,
            pricePerUnit,
            advancePayment,
            postHarvestProcess,
            beanSize,
            beanShape,
            cropYear,
            scaScore,
            moisture,
            maxDefects,
            minDefects,
            packagingForShipment,
            minimumQuantity,
            country,
            state,
            cityDistrict,
            pincode,
            talukVillage,
            address,
            availableDate: availableDate ? new Date(availableDate) : null,
            productImages,
            productvideofile, // ✅ save video path
            productFile, // ✅ save quality report PDF
            agreeTermsAndCondition,
            status: normalizedStatus,
            vendorName,
            vendorId,
            weightUnitName,
            Certifications,
            Cupping_Notes,
            altitude: altitude !== undefined && altitude !== "" ? Number(altitude) : undefined,
            altitudeType: altitudeType || "meter",
        };

        if (subsubcategoryId && String(subsubcategoryId).trim() !== "") {
            productData.subsubcategoryId = subsubcategoryId;
            productData.subsubcategoryName = subsubcategory?.subsubcategoryName || "";
        }

        // ---- Farmer bid limit enforcement (for posting listings) ----
        if (vendorId) {
            const farmer = await Farmer.findById(vendorId).select("bidLimit currentPlanName");
            if (farmer && farmer.bidLimit <= 0) {
                return res.status(403).json({
                    success: false,
                    code: "BID_LIMIT_EXHAUSTED",
                    message: "You have exhausted your bid limit. Please upgrade your subscription plan.",
                });
            }
        }
        // ---- End bid limit enforcement ----

        const product = new Product(productData);
        await product.save();

        try {
            const vName = vendorName || "Vendor";
            const pTitle = productTitle || "New Product";

            await InAppNotification.create({
                userId: "",
                notificationType: "PRODUCT_CREATED",
                thumbnailTitle: "New product created",
                notifyTo: "admin",
                message: `${vName} created a product: ${pTitle} (Status: ${normalizedStatus}).`,
                metaData: {
                    productId: String(product._id),
                    vendorId: vendorId ? String(vendorId) : null,
                    vendorName: vendorName || "",
                    status: normalizedStatus,
                    categoryId: categoryId ? String(categoryId) : null,
                    subcategoryId: subcategoryId ? String(subcategoryId) : null,
                },
                status: "unread",
            });
        } catch (notiErr) {
            console.error("In-app notification save failed:", notiErr.message);
        }

        // Decrement bidLimit for posting a product
        if (vendorId) {
            await Farmer.findByIdAndUpdate(vendorId, { $inc: { bidLimit: -1 } });
        }

        return res.status(201).json({
            success: true,
            message: "Product created successfully",
            data: product,
        });
    } catch (err) {
        console.error("Create Product Error:", err);
        return res.status(500).json({
            success: false,
            message: err.message || "Failed to create product",
        });
    }
};


exports.updateProductStatus = async (req, res) => {
    try {
        const { status } = req.body;

        const normalizedStatus =
            String(status || "").toLowerCase() === "active" ? "Active" : "Inactive";

        // Read previous status before updating so we know if it actually changed
        const previousProduct = await Product.findById(req.params.id).lean();
        if (!previousProduct) {
            return res.status(404).json({ success: false, message: "Product not found" });
        }
        const wasAlreadyActive = previousProduct.status === "Active";

        // ✅ update product
        const updatedProduct = await Product.findByIdAndUpdate(
            req.params.id,
            { status: normalizedStatus },
            { new: true }
        );

        if (!updatedProduct) {
            return res.status(404).json({ success: false, message: "Product not found" });
        }

        // ✅ Vendor push + in-app notification
        try {
            let vendorObjectId = null;
            if (
                updatedProduct.vendorId &&
                mongoose.Types.ObjectId.isValid(updatedProduct.vendorId)
            ) {
                vendorObjectId = new mongoose.Types.ObjectId(updatedProduct.vendorId);
            }

            const vendor = vendorObjectId ? await Farmer.findById(vendorObjectId) : null;
            const fcmToken = vendor?.fcmToken;

            const title = "Product Status Updated";
            const body =
                normalizedStatus === "Active"
                    ? `✅ Your product "${updatedProduct.productTitle}" is now Active.`
                    : `⏸️ Your product "${updatedProduct.productTitle}" is now Inactive.`;

            if (fcmToken) {
                await sendPushNotification(fcmToken, title, body, {
                    notificationType: "PRODUCT_STATUS_UPDATED",
                    productId: String(updatedProduct._id),
                });
            }

            // In-app notification to vendor/farmer
            if (vendorObjectId) {
                await InAppNotification.create({
                    userId: String(vendorObjectId),
                    notificationType: "PRODUCT_STATUS_UPDATED",
                    thumbnailTitle: title,
                    notifyTo: "vendor",
                    message: body,
                    metaData: {
                        productId: String(updatedProduct._id),
                        productTitle: updatedProduct.productTitle,
                        status: normalizedStatus,
                    },
                    status: "unread",
                });
            }
        } catch (e) {
            console.log("Vendor push/in-app failed:", e.message);
        }

        // ✅ If status changed TO Active -> push + in-app to ALL traders
        if (normalizedStatus === "Active" && !wasAlreadyActive) {
            try {
                const traders = await Trader.find(
                    { fcmToken: { $exists: true, $ne: "" } },
                    { fcmToken: 1, _id: 1 }
                ).lean();

                const uniqueTokens = [...new Set(traders.map((t) => t.fcmToken).filter(Boolean))];

                if (uniqueTokens.length) {
                    const title = "New Product Available";
                    const body = `🔥 "${updatedProduct.productTitle}" is now Active. Check it out!`;
                    const data = { notificationType: "NEW_PRODUCT_AVAILABLE", productId: String(updatedProduct._id) };

                    const BATCH_SIZE = 400;
                    for (let i = 0; i < uniqueTokens.length; i += BATCH_SIZE) {
                        const batch = uniqueTokens.slice(i, i + BATCH_SIZE);
                        await Promise.allSettled(
                            batch.map((token) => sendTraderPushnotification(token, title, body, data))
                        );
                    }

                    console.log(`Trader push sent to ${uniqueTokens.length} unique devices`);
                }

                // In-app notification for every trader (by _id, not by token)
                if (traders.length) {
                    await Promise.allSettled(
                        traders.map((t) =>
                            InAppNotification.create({
                                userId: String(t._id),
                                notificationType: "NEW_PRODUCT_AVAILABLE",
                                thumbnailTitle: "New Product Available",
                                notifyTo: "customer",
                                message: `🔥 "${updatedProduct.productTitle}" is now Active. Check it out!`,
                                metaData: {
                                    productId: String(updatedProduct._id),
                                    productTitle: updatedProduct.productTitle,
                                },
                                status: "unread",
                            })
                        )
                    );
                    console.log(`In-app notifications saved for ${traders.length} traders`);
                }
            } catch (e) {
                console.log("Trader push/in-app failed:", e.message);
            }
        }

        return res.status(200).json({
            success: true,
            message: "Status updated successfully",
            data: updatedProduct,
        });
    } catch (err) {
        console.log("updateProductStatus error:", err);
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.getAllProducts = async (req, res) => {
    try {
        const products = await Product.find().sort({ createdAt: -1 });
        res.status(200).json({ success: true, data: products });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};




// exports.updateProduct = async (req, res) => {
//     try {
//         const updateData = { ...req.body };

//         // ✅ existingImages from frontend (after deletions)
//         let existingImages = [];
//         try {
//             if (req.body.existingImages) {
//                 existingImages = JSON.parse(req.body.existingImages);
//             }
//         } catch (e) {
//             existingImages = [];
//         }

//         const newImages = (req.files || []).map((f) => String(f.path).replace(/\\/g, "/"));

//         updateData.productImages = [...existingImages, ...newImages];

//         const updated = await Product.findByIdAndUpdate(req.params.id, updateData, { new: true });
//         return res.status(200).json({ success: true, data: updated });
//     } catch (err) {
//         return res.status(500).json({ success: false, message: err.message });
//     }
// };

exports.updateProduct = async (req, res) => {
    try {
        const { id } = req.params;

        const existingProduct = await Product.findById(id);
        if (!existingProduct) {
            return res.status(404).json({
                success: false,
                message: "Product not found",
            });
        }

        const updateData = { ...req.body };

        // ✅ normalize status
        if (req.body.status !== undefined) {
            updateData.status =
                String(req.body.status || "").toLowerCase() === "active"
                    ? "Active"
                    : "Inactive";
        }

        // ✅ parse existingImages from frontend
        let existingImages = existingProduct.productImages || [];
        try {
            if (req.body.existingImages) {
                existingImages = JSON.parse(req.body.existingImages);
                if (!Array.isArray(existingImages)) {
                    existingImages = existingProduct.productImages || [];
                }
            }
        } catch (error) {
            existingImages = existingProduct.productImages || [];
        }

        // With Cloudinary, file.path is the full CDN URL
        let newImages = (req.files?.productImages || []).map((file) => file.path);
        // Also accept pre-uploaded Cloudinary URLs from frontend
        if (!newImages.length && req.body?.productImageUrls) {
            try { newImages = JSON.parse(req.body.productImageUrls); } catch {
                newImages = String(req.body.productImageUrls).split(",").filter(Boolean);
            }
        }

        updateData.productImages = [...existingImages, ...newImages];

        // ✅ video update logic
        const newVideo = req.files?.productvideofile?.[0]?.path || req.body?.productVideoUrl || null;

        // if new video uploaded -> replace old video
        // else if frontend sends existing video -> keep it
        // else keep old DB video
        if (newVideo) {
            updateData.productvideofile = newVideo;
        } else if (req.body.existingProductVideo !== undefined) {
            updateData.productvideofile = req.body.existingProductVideo || "";
        } else {
            updateData.productvideofile = existingProduct.productvideofile || "";
        }

        // ✅ product file (quality report) update logic
        const newFile = req.files?.productFile?.[0]?.path || null;

        if (newFile) {
            updateData.productFile = newFile;
        } else if (req.body.existingProductFile !== undefined) {
            updateData.productFile = req.body.existingProductFile || "";
        } else {
            updateData.productFile = existingProduct.productFile || "";
        }

        // ✅ number safety
        if (req.body.quantity !== undefined) {
            const qtyNum = Number(req.body.quantity);
            if (Number.isFinite(qtyNum) && qtyNum >= 0) {
                updateData.quantity = qtyNum;
            }
        }

        if (req.body.availableDate) {
            updateData.availableDate = new Date(req.body.availableDate);
        }

        // ✅ category/subcategory names refresh if ids changed
        if (updateData.categoryId) {
            const category = await Category.findById(updateData.categoryId);
            updateData.categoryName = category?.Categoryname || "";
        }

        if (updateData.subcategoryId) {
            const subcategory = await Subcategory.findById(updateData.subcategoryId);
            updateData.subcategoryName = subcategory?.subcategoryName || "";
        }

        if (
            updateData.subsubcategoryId &&
            String(updateData.subsubcategoryId).trim() !== ""
        ) {
            const subsubcategory = await Subsubcategory.findById(updateData.subsubcategoryId);
            updateData.subsubcategoryName = subsubcategory?.subsubcategoryName || "";
        } else if (updateData.subsubcategoryId === "" || updateData.subsubcategoryId === null) {
            updateData.subsubcategoryId = undefined;
            updateData.subsubcategoryName = undefined;
        }

        const updated = await Product.findByIdAndUpdate(id, updateData, {
            new: true,
            runValidators: true,
        });

        return res.status(200).json({
            success: true,
            message: "Product updated successfully",
            data: updated,
        });
    } catch (err) {
        console.error("updateProduct error:", err);
        return res.status(500).json({
            success: false,
            message: err.message || "Failed to update product",
        });
    }
};

exports.deleteProduct = async (req, res) => {
    try {
        await Product.findByIdAndDelete(req.params.id);
        res.status(200).json({ success: true, message: "Product deleted" });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

exports.getProductById = async (req, res) => {
    try {
        const { id } = req.params;
        const product = await Product.findById(id);
        if (!product) {
            return res.status(404).json({
                success: false,
                message: "Product not found"
            });
        }

        res.status(200).json({
            success: true,
            data: product
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({
            success: false,
            message: "Server error while fetching product"
        });
    }
};

exports.getActiveProducts = async (req, res) => {
    try {
        const products = await Product.find({ status: "Active" }).sort({ createdAt: -1 });

        res.status(200).json({
            success: true,
            data: products
        });

    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

exports.getInactiveProducts = async (req, res) => {
    try {
        const products = await Product.find({ status: "Inactive" }).sort({ createdAt: -1 });

        res.status(200).json({
            success: true,
            data: products
        });

    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};


exports.getProductsBySubcategory = async (req, res) => {
    try {
        const { subcategoryId } = req.params;

        const products = await Product.find({
            subcategoryId,
            status: "Active"
        }).sort({ createdAt: -1 });

        res.status(200).json({
            success: true,
            data: products
        });

    } catch (err) {
        res.status(500).json({
            success: false,
            message: err.message
        });
    }
};


exports.getProductsBySubSubcategory = async (req, res) => {
    try {
        const { subsubcategoryId } = req.params;

        const products = await Product.find({
            subsubcategoryId,
            status: "Active"   // ✅ IMPORTANT
        }).sort({ createdAt: -1 });

        res.status(200).json({
            success: true,
            data: products
        });

    } catch (err) {
        res.status(500).json({
            success: false,
            message: err.message
        });
    }
};

// After Payment

exports.lockProductAfterPayment = async (req, res) => {
    try {
        const { userId, productId, paymentId, orderId } = req.body;

        if (!userId || !productId || !paymentId) {
            return res.status(400).json({ error: "Missing payment data" });
        }

        const product = await Product.findById(productId);
        if (!product) {
            return res.status(404).json({ error: "Product not found" });
        }

        // Check if already locked
        if (
            product.lockedBy &&
            product.lockExpiresAt &&
            product.lockExpiresAt > new Date()
        ) {
            return res.status(403).json({ error: "Product already locked" });
        }

        // 💾 Save payment
        await Payment.create({
            userId,
            productId,
            amount: 99,
            paymentId,
            orderId,
            status: "success"
        });

        product.lockedBy = userId;
        product.lockExpiresAt = new Date(Date.now() + 20 * 60 * 1000);

        await product.save();

        res.json({
            success: true,
            message: "Payment success & product locked",
            lockExpiresAt: product.lockExpiresAt
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

exports.getProductLockStatus = async (req, res) => {
    try {
        const product = await Product.findById(req.params.productId)
            .select("lockedBy lockExpiresAt");

        if (
            product?.lockedBy &&
            product.lockExpiresAt > new Date()
        ) {
            return res.json({
                locked: true,
                lockedBy: product.lockedBy,
                lockExpiresAt: product.lockExpiresAt
            });
        }

        res.json({ locked: false });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

exports.getProductsByVendor = async (req, res) => {
    try {
        const { vendorId } = req.params;

        if (!vendorId) {
            return res.status(400).json({
                success: false,
                message: "Vendor ID is required",
            });
        }

        const products = await Product.find({ vendorId })
            .sort({ createdAt: -1 });

        res.status(200).json({
            success: true,
            count: products.length,
            data: products,
        });
    } catch (err) {
        console.error("Get Products By Vendor Error:", err);
        res.status(500).json({
            success: false,
            message: "Failed to fetch vendor products",
        });
    }
};


exports.getProductsByVendordata = async (req, res) => {
    try {
        const { vendorId } = req.params;

        if (!vendorId) {
            return res.status(400).json({
                success: false,
                message: "Vendor ID is required",
            });
        }

        const products = await Product.find({
            vendorId: vendorId,
            status: "Active",
        }).sort({ createdAt: -1 });

        res.status(200).json({
            success: true,
            count: products.length,
            data: products,
        });
    } catch (err) {
        console.error("Get Products By Vendor Error:", err);
        res.status(500).json({
            success: false,
            message: "Failed to fetch vendor products",
        });
    }
};



exports.searchProducts = async (req, res) => {
    try {
        const {
            keyword,
            categoryId,
            subcategoryId,
            subsubcategoryId,
            vendorId,
            status,
            minPrice,
            maxPrice,
            state,
            cityDistrict,
            pincode,
            talukVillage,
        } = req.query;

        let filter = {};

        if (keyword) {
            filter.productTitle = {
                $regex: keyword,
                $options: "i"
            };
        }

        if (categoryId) filter.categoryId = categoryId;
        if (subcategoryId) filter.subcategoryId = subcategoryId;
        if (subsubcategoryId) filter.subsubcategoryId = subsubcategoryId;


        if (vendorId) filter.vendorId = vendorId;

        if (status) {
            filter.status = status.toLowerCase() === "active" ? "Active" : "Inactive";
        }

        if (minPrice || maxPrice) {
            filter.pricePerUnit = {};
            if (minPrice) filter.pricePerUnit.$gte = Number(minPrice);
            if (maxPrice) filter.pricePerUnit.$lte = Number(maxPrice);
        }

        const products = await Product.find(filter)
            .sort({ createdAt: -1 });

        res.status(200).json({
            success: true,
            count: products.length,
            data: products
        });

    } catch (err) {
        console.error("Search Products Error:", err);
        res.status(500).json({
            success: false,
            message: "Failed to search products"
        });
    }
};



exports.toggleFeatureProduct = async (req, res) => {
    try {
        const { id } = req.params;

        const product = await Product.findById(id);
        if (!product) {
            return res.status(404).json({ success: false, message: "Product not found" });
        }

        product.fetureProduct = !product.fetureProduct; // ✅ match schema
        await product.save();

        return res.status(200).json({
            success: true,
            message: `Feature status toggled to ${product.fetureProduct}`,
            data: product,
        });
    } catch (err) {
        console.log("toggleFeatureProduct error:", err);
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.getFeaturedProducts = async (req, res) => {
    try {
        const products = await Product.find({
            $or: [
                { isFeatured: true },   // New field for farmer subscription featured products
                { fetureProduct: true }  // Legacy field for backward compatibility
            ],
            status: "Active",
        }).sort({ createdAt: -1 });

        return res.status(200).json({
            success: true,
            total: products.length,
            data: products,
        });
    } catch (err) {
        console.log("getFeaturedProducts error:", err);
        return res.status(500).json({
            success: false,
            message: err.message || "Server Error",
        });
    }
};


exports.uploadProductFile = async (req, res) => {
    try {
        const { id } = req.params;

        const product = await Product.findById(id);
        if (!product) {
            return res.status(404).json({ success: false, message: "Product not found" });
        }

        if (!req.file) {
            return res.status(400).json({ success: false, message: "No file uploaded" });
        }

        product.productFile = req.file.path;
        await product.save();

        return res.status(200).json({
            success: true,
            message: "Product file uploaded successfully",
            data: product,
        });
    } catch (err) {
        console.log("uploadProductFile error:", err);
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.uploadSoldFile = async (req, res) => {
    try {
        const { id } = req.params;
        const product = await Product.findById(id);
        if (!product) {
            return res.status(404).json({ success: false, message: "Product not found" });
        }
        if (!req.file) {
            return res.status(400).json({ success: false, message: "No file uploaded" });
        }
        product.soldFile = req.file.path;
        await product.save();
        return res.status(200).json({
            success: true,
            message: "Sold document uploaded successfully",
            data: product,
        });
    } catch (err) {
        console.log("uploadSoldFile error:", err);
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.clearProductFile = async (req, res) => {
    try {
        const { id } = req.params;
        const { fileType } = req.body;
        if (!["productFile", "soldFile"].includes(fileType)) {
            return res.status(400).json({ success: false, message: "Invalid fileType" });
        }
        const updated = await Product.findByIdAndUpdate(
            id,
            { $set: { [fileType]: "" } },
            { new: true }
        );
        if (!updated) return res.status(404).json({ success: false, message: "Product not found" });
        return res.status(200).json({ success: true, message: "File removed", data: updated });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
};

exports.updateSellingDetails = async (req, res) => {
    try {
        const { productId, vendorId, sellingQuantity, sellingDate } = req.body;

        if (!productId || !vendorId) {
            return res.status(400).json({ success: false, message: "productId and vendorId are required" });
        }

        const qty = Number(sellingQuantity);
        if (!Number.isFinite(qty) || qty < 0) {
            return res.status(400).json({ success: false, message: "sellingQuantity must be a valid number >= 0" });
        }

        const product = await Product.findOne({ _id: productId, vendorId: String(vendorId) });
        if (!product) {
            return res.status(404).json({
                success: false,
                message: "Product not found for this vendorId + productId",
            });
        }

        product.sellingQuantity = qty;

        product.sellingDate = sellingDate ? new Date(sellingDate) : new Date();

        await product.save();

        return res.status(200).json({
            success: true,
            message: "Selling details updated",
            data: product,
        });
    } catch (err) {
        console.log("updateSellingDetails error:", err);
        return res.status(500).json({ success: false, message: err.message });
    }
};


exports.updateProductBidActive = async (req, res) => {
    try {
        const { productId, vendorId } = req.body;

        if (!productId || !vendorId) {
            return res.status(400).json({
                success: false,
                message: "productId and vendorId are required",
            });
        }

        // Read current state first
        const existing = await Product.findOne(
            { _id: productId, vendorId: String(vendorId) },
            { bidActive: 1 }
        ).lean();

        if (!existing) {
            return res.status(404).json({
                success: false,
                message: "Product not found for this vendorId + productId",
            });
        }

        const currentBidActive = Boolean(existing.bidActive);
        const newBidActive = !currentBidActive;

        // Atomic compare-and-swap: only update if bidActive is still the value we read.
        // Prevents duplicate notifications when the button is tapped twice simultaneously.
        const product = await Product.findOneAndUpdate(
            { _id: productId, vendorId: String(vendorId), bidActive: currentBidActive },
            {
                $set: {
                    bidActive: newBidActive,
                    bidActivatedAt: newBidActive ? new Date() : null,
                },
            },
            { new: true }
        );

        if (!product) {
            // Another concurrent request already toggled — return current state silently
            const current = await Product.findOne({ _id: productId }).lean();
            return res.status(200).json({ success: true, message: "Bid state already updated", data: current });
        }

        // ✅ If bidActive turned ON -> notify ALL traders
        if (product.bidActive === true) {
            try {
                const traders = await Trader.find(
                    { fcmToken: { $exists: true, $ne: "" } },
                    { _id: 1, fcmToken: 1 }
                ).lean();

                // Deduplicate tokens — same device registered under multiple accounts
                // would otherwise receive the notification twice
                const uniqueTokens = [...new Set(traders.map((t) => t.fcmToken).filter(Boolean))];

                if (uniqueTokens.length) {
                    const title = "Bidding Started";
                    const body = `✅ Bidding is now available for "${product.productTitle}". Place your bid now!`;
                    const data = { notificationType: "BID_ACTIVE", productId: String(product._id) };

                    const BATCH_SIZE = 400;
                    for (let i = 0; i < uniqueTokens.length; i += BATCH_SIZE) {
                        const batch = uniqueTokens.slice(i, i + BATCH_SIZE);
                        await Promise.allSettled(
                            batch.map((token) => sendTraderPushnotification(token, title, body, data))
                        );
                    }

                    // Save in-app notifications per trader (by _id, not by token)
                    try {
                        await Promise.allSettled(
                            traders.map((t) =>
                                InAppNotification.create({
                                    userId: String(t._id),
                                    notificationType: "BID_ACTIVE",
                                    thumbnailTitle: "Bidding Started",
                                    notifyTo: "customer",
                                    message: `Bidding is now available for "${product.productTitle}". Place your bid now!`,
                                    metaData: {
                                        productId: String(product._id),
                                        productTitle: product.productTitle,
                                        vendorName: product.vendorName,
                                    },
                                    status: "unread",
                                })
                            )
                        );
                        console.log(`BID_ACTIVE in-app notifications saved for ${traders.length} traders`);
                    } catch (inAppErr) {
                        console.log("In-app notification save failed:", inAppErr.message);
                    }

                    console.log(`BidActive ON: notified ${traders.length} traders`);
                } else {
                    console.log("No traders with fcmToken found");
                }
            } catch (notiErr) {
                console.log("Trader notification failed:", notiErr.message);
            }
        }
        // ✅ If bidActive turned OFF -> notify ALL traders
        else if (product.bidActive === false) {
            try {
                const traders = await Trader.find(
                    { fcmToken: { $exists: true, $ne: "" } },
                    { _id: 1, fcmToken: 1 }
                ).lean();

                const uniqueTokensClosed = [...new Set(traders.map((t) => t.fcmToken).filter(Boolean))];

                if (uniqueTokensClosed.length) {
                    const title = "Bidding Closed";
                    const body = `❌ Bidding has ended for "${product.productTitle}"`;
                    const data = { notificationType: "BID_CLOSED", productId: String(product._id) };

                    const BATCH_SIZE = 400;
                    for (let i = 0; i < uniqueTokensClosed.length; i += BATCH_SIZE) {
                        const batch = uniqueTokensClosed.slice(i, i + BATCH_SIZE);
                        await Promise.allSettled(
                            batch.map((token) => sendTraderPushnotification(token, title, body, data))
                        );
                    }

                    // Save in-app notifications for each trader
                    try {
                        await Promise.allSettled(
                            traders.map((t) =>
                                InAppNotification.create({
                                    userId: String(t._id),
                                    notificationType: "BID_CLOSED",
                                    thumbnailTitle: "Bidding Closed",
                                    notifyTo: "customer",
                                    message: `Bidding has ended for "${product.productTitle}"`,
                                    metaData: {
                                        productId: String(product._id),
                                        productTitle: product.productTitle,
                                        vendorName: product.vendorName,
                                    },
                                    status: "unread",
                                })
                            )
                        );
                        console.log(`BID_CLOSED in-app notifications saved for ${traders.length} traders`);
                    } catch (inAppErr) {
                        console.log("In-app notification save failed:", inAppErr.message);
                    }

                    console.log(`BidActive OFF: notified ${traders.length} traders`);
                } else {
                    console.log("No traders with fcmToken found");
                }
            } catch (notiErr) {
                console.log("Trader notification failed:", notiErr.message);
            }
        }

        return res.status(200).json({
            success: true,
            message: `Product bidActive toggled to ${product.bidActive}`,
            data: product,
        });
    } catch (err) {
        console.log("toggleProductBidActive error:", err);
        return res.status(500).json({ success: false, message: err.message });
    }
};

// exports.updateProductBidActive = async (req, res) => {
//     try {
//         const { productId, vendorId } = req.body;

//         if (!productId || !vendorId) {
//             return res.status(400).json({
//                 success: false,
//                 message: "productId and vendorId are required",
//             });
//         }

//         const product = await Product.findOne({
//             _id: productId,
//             vendorId: String(vendorId),
//         });

//         if (!product) {
//             return res.status(404).json({
//                 success: false,
//                 message: "Product not found for this vendorId + productId",
//             });
//         }

//         // ✅ toggle
//         product.bidActive = !product.bidActive;
//         await product.save();

//         return res.status(200).json({
//             success: true,
//             message: `Product bidActive toggled to ${product.bidActive}`,
//             data: product,
//         });
//     } catch (err) {
//         console.log("toggleProductBidActive error:", err);
//         return res.status(500).json({ success: false, message: err.message });
//     }
// };


exports.featureProduct = async (req, res) => {
    try {
        const { productId, farmerId } = req.body;

        if (!productId || !farmerId) {
            return res.status(400).json({
                success: false,
                message: "productId and farmerId are required",
            });
        }

        // Fetch product
        const product = await Product.findOne({
            _id: productId,
            vendorId: String(farmerId),
        });

        if (!product) {
            return res.status(404).json({
                success: false,
                message: "Product not found for this farmer",
            });
        }

        // Fetch farmer and validate Pro plan + feature count
        const farmer = await Farmer.findById(farmerId).select("currentPlanName featuredListingCount");
        if (!farmer) {
            return res.status(404).json({
                success: false,
                message: "Farmer not found",
            });
        }

        const isPro = farmer.currentPlanName &&
            farmer.currentPlanName.toLowerCase().includes("pro");

        if (!isPro) {
            return res.status(403).json({
                success: false,
                message: "Only Pro plan members can feature products",
            });
        }

        if (farmer.featuredListingCount >= 1) {
            return res.status(403).json({
                success: false,
                message: "You have reached your featured listing limit for this month",
            });
        }

        // Mark product as featured
        product.isFeatured = true;
        product.featuredAt = new Date();
        await product.save();

        // Increment featured count
        await Farmer.findByIdAndUpdate(farmerId, { $inc: { featuredListingCount: 1 } });

        return res.status(200).json({
            success: true,
            message: "Product marked as featured",
            data: product,
        });
    } catch (err) {
        console.log("featureProduct error:", err);
        return res.status(500).json({ success: false, message: err.message });
    }
};

// exports.updateProductBidActive = async (req, res) => {
//     try {
//         const { productId, vendorId, bidActive } = req.body;

//         if (!productId || !vendorId) {
//             return res.status(400).json({
//                 success: false,
//                 message: "productId and vendorId are required",
//             });
//         }

//         const product = await Product.findOne({ _id: productId, vendorId: String(vendorId) });
//         if (!product) {
//             return res.status(404).json({
//                 success: false,
//                 message: "Product not found for this vendorId + productId",
//             });
//         }

//         product.bidActive = Boolean(bidActive);
//         await product.save();

//         return res.status(200).json({
//             success: true,
//             message: `Product bidActive updated to ${product.bidActive}`,
//             data: product,
//         });
//     } catch (err) {
//         console.log("updateProductBidActive error:", err);
//         return res.status(500).json({ success: false, message: err.message });
//     }
// };