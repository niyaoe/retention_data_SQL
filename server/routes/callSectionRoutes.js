
const express = require("express");
const router = express.Router();

const {
    getCaseStatuses,
    createCaseStatus,
    updateCaseStatus,
    getCaseSubstatuses,
    createCaseSubstatus,
    updateCaseSubstatus,
    getCallCase,
    saveCallCase,
    getCallCaseHistory,
    getAdminCaseStatuses,

    getFollowupSummary,
    getFollowups,
    getManagerTelecallers, 


    getWelcomeStatuses,
    createWelcomeStatus,
    updateWelcomeStatus,
    getWelcomeSubstatuses,
    createWelcomeSubstatus,
    updateWelcomeSubstatus,
    getAdminWelcomeStatuses,
    getWelcomeCall,
    saveWelcomeCall,

    getWelcomeFollowupSummary,
    getWelcomeFollowups,

} = require("../controllers/callSectionController");

const {
    getTelecallerDashboard,
} = require("../controllers/telecallerDashboardController");



const {
    protect,
    authorize,
} = require("../middleware/authMiddleware");

// STATUS ROUTES
router.get("/statuses", protect, getCaseStatuses);

router.post(
    "/statuses",
    protect,
    authorize("admin"),
    createCaseStatus
);

router.put(
    "/statuses/:id",
    protect,
    authorize("admin"),
    updateCaseStatus
);

// SUBSTATUS ROUTES
router.get(
    "/statuses/:id/substatuses",
    protect,
    getCaseSubstatuses
);

router.post(
    "/substatuses",
    protect,
    authorize("admin"),
    createCaseSubstatus
);

router.put(
    "/substatuses/:id",
    protect,
    authorize("admin"),
    updateCaseSubstatus
);

router.get(
    "/admin/statuses",
    protect,
    authorize("admin"),
    getAdminCaseStatuses
);

// FOLLOW-UP ROUTES
router.get("/followups/summary", protect, getFollowupSummary);

router.get("/followups", protect, getFollowups);

// MANAGER TELECALLER LIST
router.get(
    "/followups/telecallers",
    protect,
    authorize("manager"),
    getManagerTelecallers
);

// TELECALLER DASHBOARD
router.get(
    "/telecaller-dashboard",
    protect,

    getTelecallerDashboard
);

// WELCOME CALL STATUS MANAGEMENT
router.get("/welcome/statuses", protect, getWelcomeStatuses);

router.post(
    "/welcome/statuses",
    protect,
    authorize("admin"),
    createWelcomeStatus
);

router.put(
    "/welcome/statuses/:id",
    protect,
    authorize("admin"),
    updateWelcomeStatus
);

router.get(
    "/welcome/statuses/:id/substatuses",
    protect,
    getWelcomeSubstatuses
);

router.post(
    "/welcome/substatuses",
    protect,
    authorize("admin"),
    createWelcomeSubstatus
);

router.put(
    "/welcome/substatuses/:id",
    protect,
    authorize("admin"),
    updateWelcomeSubstatus
);

router.get(
    "/welcome/admin/statuses",
    protect,
    authorize("admin"),
    getAdminWelcomeStatuses
);

// WELCOME CALL FOLLOW-UP DASHBOARD
router.get(
    "/welcome/followups/summary",
    protect,
    getWelcomeFollowupSummary
);

router.get(
    "/welcome/followups",
    protect,
    getWelcomeFollowups
);


// WELCOME CALL RECORD
router.get(
    "/welcome/:chassisNumber",
    protect,
    getWelcomeCall
);

router.put(
    "/welcome/:chassisNumber",
    protect,
    authorize("admin", "user"),
    saveWelcomeCall
);



router.get("/:chassisNumber", protect, getCallCase);

router.put("/:chassisNumber", protect, authorize("admin", "user"), saveCallCase);

router.get("/:chassisNumber/history", protect, getCallCaseHistory);

module.exports = router;
