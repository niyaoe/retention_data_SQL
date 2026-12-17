
const express = require("express");
const router = express.Router();

const {
  getChassisMaster,
  getChassisMasterDetails,
  updateSalesContactDetails,
  getCreateChassisOptions,
  createChassis,
} = require("../controllers/chassisMasterController");

const { protect } = require("../middleware/authMiddleware");

// Get chassis list
router.get("/", protect, getChassisMaster);

// Get create form dropdown options
router.get("/create-options", protect, getCreateChassisOptions);

// Create new chassis
router.post("/", protect, createChassis);

// Get chassis details
router.get("/:chassisNumber", protect, getChassisMasterDetails);

// Update sales contact details
router.put(
  "/:chassisNumber/sales-contact",
  protect,
  updateSalesContactDetails
);

module.exports = router;
