const router = require("express").Router();
const { handleNotification } = require("../Controller/AppleNotification");

// Apple App Store Server Notifications webhook
router.post("/notifications", handleNotification);

module.exports = router;
