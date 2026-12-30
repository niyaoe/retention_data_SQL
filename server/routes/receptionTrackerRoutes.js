
const express = require("express");
const router = express.Router();

const {
  getReceptionRecords,
  getReceptionOptions,
  createReceptionRecord,
  updateReceptionRecord,
  deleteReceptionRecord,
  getReceptionChassisDetails,
} = require("../controllers/receptionTrackerController");

const { protect, authorize } = require("../middleware/authMiddleware");

router.use(protect);
router.use(authorize("admin", "user", "manager"));

router.get("/options", getReceptionOptions);
router.get("/", getReceptionRecords);
router.get("/lookup-chassis/:chassisNumber", getReceptionChassisDetails);
router.post("/", createReceptionRecord);
router.put("/:id", updateReceptionRecord);

// Only administrators can delete.
router.delete("/:id", authorize("admin"), deleteReceptionRecord);

module.exports = router;
