const express = require("express");
const router = express.Router();

const {
    getPsfRecords,
    getPsfRecordDetails,
    getPsfConcernTypes,
    updatePsfRecord,
} = require("../controllers/psfController");

const {
    createPsfCall,
    getPsfCallHistory,
    getPsfFollowUps,
    completePsfFollowUp,
} = require("../controllers/psfCallController");

const {
    protect,
    authorize,
} = require("../middleware/authMiddleware");

const {
  getPsfDashboard,
} = require("../controllers/psfDashboardController");

const psfAccess = require("../middleware/psfAccess");

// Shared login and PSF branch permissions
router.use(protect);
router.use(authorize("admin", "manager", "user"));
router.use(psfAccess);


router.get("/dashboard", getPsfDashboard);

router.post("/records/:id/call", createPsfCall);

router.put("/records/:id", updatePsfRecord);

router.get("/records/:id/history", getPsfCallHistory);

router.get("/follow-ups", getPsfFollowUps);

router.patch(
    "/follow-ups/:historyId/complete",
    completePsfFollowUp
);

// Concern types
router.get("/concern-types", getPsfConcernTypes);

// Records
router.get("/records", getPsfRecords);
router.get("/records/:id", getPsfRecordDetails);

module.exports = router;