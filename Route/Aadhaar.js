const express = require("express");
const router = express.Router();
const controller = require("../Controller/Aadhaar");

router.post("/generate-url", controller.generateUrl);
router.get("/callback", controller.callback);
router.post("/fetch-data", controller.fetchData);
router.post("/get-data-only", controller.getDataOnly);
router.get("/status/:userType/:userId", controller.getStatus);

module.exports = router;
