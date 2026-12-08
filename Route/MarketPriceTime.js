const express = require("express");
const router = express.Router();
const controller = require("../Controller/MarketPriceTime");

router.get("/get", controller.getMarketPriceTime);
router.put("/set", controller.setMarketPriceTime);

module.exports = router;
