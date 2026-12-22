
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

    getSAFollowupSummary,
    getSAFollowups,

} = require("../controllers/callSectionController");

const {
    getTelecallerDashboard,
} = require("../controllers/telecallerDashboardController");


const {
    getSAStatuses,
    getSASubstatuses,
    getAdminSAStatuses,
    createSAStatus,
    updateSAStatus,
    createSASubstatus,
    updateSASubstatus,
    getSACall,
    saveSACall,
} = require("../controllers/saCallController");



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

// SA CALL STATUS MANAGEMENT
router.get("/sa/statuses", protect, getSAStatuses);

router.get(
    "/sa/statuses/:id/substatuses",
    protect,
    getSASubstatuses
);

router.get(
    "/sa/admin/statuses",
    protect,
    authorize("admin"),
    getAdminSAStatuses
);

router.post(
    "/sa/statuses",
    protect,
    authorize("admin"),
    createSAStatus
);

router.put(
    "/sa/statuses/:id",
    protect,
    authorize("admin"),
    updateSAStatus
);

router.post(
    "/sa/substatuses",
    protect,
    authorize("admin"),
    createSASubstatus
);

router.put(
    "/sa/substatuses/:id",
    protect,
    authorize("admin"),
    updateSASubstatus
);

// SA CALL RECORD

router.get(
    "/sa/followups/summary",
    protect,
    getSAFollowupSummary
);

router.get(
    "/sa/followups",
    protect,
    getSAFollowups
);

router.get("/sa/:chassisNumber", protect, getSACall);


router.put(
    "/sa/:chassisNumber",
    protect,
    authorize("admin", "user"),
    saveSACall
);







router.get("/:chassisNumber", protect, getCallCase);

router.put("/:chassisNumber", protect, authorize("admin", "user"), saveCallCase);

router.get("/:chassisNumber/history", protect, getCallCaseHistory);

module.exports = router;
