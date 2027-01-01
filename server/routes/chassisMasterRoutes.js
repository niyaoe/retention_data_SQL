
const express = require("express");
const router = express.Router();

const {
  getChassisMaster,
  getChassisMasterDetails,
  updateSalesContactDetails,
  getCreateChassisOptions,
  createChassis,
  addSalesInfoToChassis,
  getPincodeDetails
} = require("../controllers/chassisMasterController");

const { protect } = require("../middleware/authMiddleware");

const {
  verifyChassisExcelApiKey,
} = require("../middleware/chassisExcelApiKey");

// ========================================
// EXTERNAL EXCEL API - READ ONLY
// ========================================

// Excel: Get chassis list
router.get(
  "/excel",
  verifyChassisExcelApiKey,
  getChassisMaster
);

// Excel: Get individual chassis details
router.get(
  "/excel/:chassisNumber",
  verifyChassisExcelApiKey,
  getChassisMasterDetails
);

// ========================================
// EXISTING APPLICATION ROUTES
// ========================================

router.get("/", protect, getChassisMaster);

router.post(
  "/:chassisNumber/sales-info",
  protect,
  addSalesInfoToChassis
);

router.get(
  "/pincode/:postalCode",
  protect,
  getPincodeDetails
);

router.get("/create-options", protect, getCreateChassisOptions);

router.post("/", protect, createChassis);

router.get("/:chassisNumber", protect, getChassisMasterDetails);

router.put(
  "/:chassisNumber/sales-contact",
  protect,
  updateSalesContactDetails
);

module.exports = router;
