const express = require("express");
const router = express.Router();

const {
  getCxms,
  createCxm,
  updateCxm,
  updateCxmStatus,
} = require("../controllers/cxmController");

router.get("/", getCxms);
router.post("/", createCxm);
router.put("/:id", updateCxm);
router.patch("/:id/status", updateCxmStatus);

module.exports = router;