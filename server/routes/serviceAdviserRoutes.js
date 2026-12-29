
const express = require("express");

const {
  getServiceAdvisers,
  createServiceAdviser,
  updateServiceAdviser,
  updateServiceAdviserStatus,
  syncServiceAdvisers,
} = require("../controllers/serviceAdviserController");

const {
  protect,
  authorize,
} = require("../middleware/authMiddleware");

const router = express.Router();

// All authenticated users can view advisers.
router.get("/", protect, getServiceAdvisers);

// Admin-only operations.
router.post(
  "/",
  protect,
  authorize("admin"),
  createServiceAdviser
);

router.put(
  "/:id",
  protect,
  authorize("admin"),
  updateServiceAdviser
);

router.patch(
  "/:id/status",
  protect,
  authorize("admin"),
  updateServiceAdviserStatus
);

router.post(
  "/sync",
  protect,
  authorize("admin"),
  syncServiceAdvisers
);

module.exports = router;
