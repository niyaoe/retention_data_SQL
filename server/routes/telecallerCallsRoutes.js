const express = require("express");
const router = express.Router();

const { protect, authorize } = require("../middleware/authMiddleware");

const {
  getTelecallerCallsSummary,
} = require("../controllers/telecallerCallsController");

router.get(
    "/",
    protect,
    getTelecallerCallsSummary
);

module.exports = router;