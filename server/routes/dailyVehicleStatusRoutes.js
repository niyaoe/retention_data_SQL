const express = require("express");
const router = express.Router();

const { protect } = require("../middleware/authMiddleware");

const {
    getAssignedBranches,
  getReport,
  getPreviousBalance,
  getReportHistory,
  saveReport,
  updateReport,
  getAllBranchReports,
} = require("../controllers/dailyVehicleStatusController");

router.use(protect);

router.get("/branches", getAssignedBranches);

router.get("/", getReport);
router.get("/previous", getPreviousBalance);
router.get("/history", getReportHistory);
router.get("/all", getAllBranchReports);



router.post("/", saveReport);
router.put("/:id", updateReport);

module.exports = router;