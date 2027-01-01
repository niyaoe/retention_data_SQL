const { pool } = require("../config/db");

const VEHICLE_CATEGORIES = ["BEV", "PV", "CV", "LMM", "BS"];

// Current date in India
const getTodayDate = () => {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
};

const isValidDate = (date) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || "")) return false;

  const parsed = new Date(`${date}T00:00:00Z`);

  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === date
  );
};

const validateBranchId = (branchId) => {
  return Number.isInteger(Number(branchId)) && Number(branchId) > 0;
};

// Admin can access all branches.
// Manager and user can access only user_branch_access assignments.
const getAllowedBranches = async (user) => {
  if (user.role === "admin") {
    return null; // null means unrestricted
  }

  const [rows] = await pool.query(
    `SELECT branch_id
     FROM user_branch_access
     WHERE user_id = ?`,
    [user.id]
  );

  return rows.map((row) => Number(row.branch_id));
};

const checkBranchAccess = (branchId, allowedBranches) => {
  if (allowedBranches === null) return true;

  return allowedBranches.includes(Number(branchId));
};


// GET /api/daily-vehicle-status/branches
const getAssignedBranches = async (req, res) => {
  try {
    let query = `
      SELECT
        b.id,
        b.branch_name AS branchName,
        b.location_code AS locationCode,
        b.branch_short AS branchShort
      FROM branch_master b
      WHERE b.is_active = 1
    `;

    const params = [];

    // Admin gets all active branches.
    // Manager and user get only assigned active branches.
    if (req.user.role !== "admin") {
      query += `
        AND EXISTS (
          SELECT 1
          FROM user_branch_access uba
          WHERE uba.branch_id = b.id
            AND uba.user_id = ?
        )
      `;

      params.push(req.user.id);
    }

    query += " ORDER BY b.branch_name ASC";

    const [branches] = await pool.query(query, params);

    return res.json({
      success: true,
      branches,
    });
  } catch (error) {
    console.error("Get assigned branches error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch assigned branches.",
    });
  }
};

// Get latest closing balance before the requested date.
const getPreviousBalances = async (connection, branchId, reportDate) => {
  const [rows] = await connection.query(
    `SELECT
        d.vehicle_category,
        (d.opening_count + d.inflow_count - d.delivered_count) AS balance_count
     FROM daily_vehicle_status_details d
     INNER JOIN daily_vehicle_status_reports r
        ON r.id = d.report_id
     INNER JOIN (
        SELECT
            d2.vehicle_category,
            MAX(r2.report_date) AS latest_date
        FROM daily_vehicle_status_details d2
        INNER JOIN daily_vehicle_status_reports r2
            ON r2.id = d2.report_id
        WHERE r2.branch_id = ?
          AND r2.report_date < ?
        GROUP BY d2.vehicle_category
     ) latest
        ON latest.vehicle_category = d.vehicle_category
       AND latest.latest_date = r.report_date
     WHERE r.branch_id = ?`,
    [branchId, reportDate, branchId]
  );

  const balances = {};

  VEHICLE_CATEGORIES.forEach((category) => {
    balances[category] = 0;
  });

  rows.forEach((row) => {
    balances[row.vehicle_category] = Number(row.balance_count);
  });

  return balances;
};

// Validate and prepare all five categories.
const prepareDetails = (details, previousBalances, allowOpeningEdit) => {
  if (!Array.isArray(details)) {
    throw new Error("Vehicle details must be an array.");
  }

  const detailsMap = {};

  details.forEach((item) => {
    if (!VEHICLE_CATEGORIES.includes(item.vehicle_category)) {
      throw new Error(`Invalid vehicle category: ${item.vehicle_category}`);
    }

    if (detailsMap[item.vehicle_category]) {
      throw new Error(`Duplicate category: ${item.vehicle_category}`);
    }

    detailsMap[item.vehicle_category] = item;
  });

  return VEHICLE_CATEGORIES.map((category) => {
    const item = detailsMap[category];

    if (!item) {
      throw new Error(`Missing vehicle category: ${category}`);
    }

    let openingCount = previousBalances[category] || 0;

    if (allowOpeningEdit && item.opening_count !== undefined) {
      openingCount = Number(item.opening_count);
    }

    const inflowCount = Number(item.inflow_count);
    const deliveredCount = Number(item.delivered_count);

    const values = [openingCount, inflowCount, deliveredCount];

    if (
      values.some(
        (value) => !Number.isInteger(value) || value < 0
      )
    ) {
      throw new Error(
        `Counts for ${category} must be non-negative whole numbers.`
      );
    }

    const totalCount = openingCount + inflowCount;

    if (deliveredCount > totalCount) {
      throw new Error(
        `Delivered count cannot exceed total count for ${category}.`
      );
    }

    return {
      vehicle_category: category,
      opening_count: openingCount,
      inflow_count: inflowCount,
      delivered_count: deliveredCount,
      total_count: totalCount,
      balance_count: totalCount - deliveredCount,
    };
  });
};

// GET /api/daily-vehicle-status
// Query: ?branchId=1&date=2026-12-31
const getReport = async (req, res) => {
  try {
    const { branchId, date } = req.query;

    if (!validateBranchId(branchId)) {
      return res.status(400).json({
        success: false,
        message: "Valid branchId is required.",
      });
    }

    const reportDate = date || getTodayDate();

    if (!isValidDate(reportDate)) {
      return res.status(400).json({
        success: false,
        message: "Invalid report date. Use YYYY-MM-DD.",
      });
    }

    // Check branch access
    const allowedBranches = await getAllowedBranches(req.user);

    if (!checkBranchAccess(Number(branchId), allowedBranches)) {
      return res.status(403).json({
        success: false,
        message: "You do not have access to this branch.",
      });
    }

    // Fetch report with formatted date
    const [reports] = await pool.query(
      `SELECT
          id,
          branch_id,
          DATE_FORMAT(report_date, '%Y-%m-%d') AS report_date,
          created_by,
          updated_by,
          created_at,
          updated_at
       FROM daily_vehicle_status_reports
       WHERE branch_id = ?
         AND report_date = ?
       LIMIT 1`,
      [branchId, reportDate]
    );

    // No report exists: return previous closing balances
    if (!reports.length) {
      const previousBalances = await getPreviousBalances(
        pool,
        Number(branchId),
        reportDate
      );

      return res.json({
        success: true,
        exists: false,
        report: null,
        previousBalances,
      });
    }

    const report = reports[0];

    // Fetch category details
    const [details] = await pool.query(
      `SELECT
          vehicle_category,
          opening_count,
          inflow_count,
          delivered_count,
          opening_count + inflow_count AS total_count,
          opening_count + inflow_count - delivered_count AS balance_count
       FROM daily_vehicle_status_details
       WHERE report_id = ?
       ORDER BY FIELD(
          vehicle_category,
          'BEV',
          'PV',
          'CV',
          'LMM',
          'BS'
       )`,
      [report.id]
    );

    return res.json({
      success: true,
      exists: true,
      report: {
        ...report,
        details,
      },
    });

  } catch (error) {
    console.error("Get daily vehicle report error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch vehicle status report.",
    });
  }
};

// GET /api/daily-vehicle-status/previous
// Query: ?branchId=1&date=2026-12-31
const getPreviousBalance = async (req, res) => {
  try {
    const { branchId, date } = req.query;

    if (!validateBranchId(branchId)) {
      return res.status(400).json({
        success: false,
        message: "Valid branchId is required.",
      });
    }

    const reportDate = date || getTodayDate();

    if (!isValidDate(reportDate)) {
      return res.status(400).json({
        success: false,
        message: "Invalid report date. Use YYYY-MM-DD.",
      });
    }

    const allowedBranches = await getAllowedBranches(req.user);

    if (!checkBranchAccess(branchId, allowedBranches)) {
      return res.status(403).json({
        success: false,
        message: "You do not have access to this branch.",
      });
    }

    const balances = await getPreviousBalances(
      pool,
      Number(branchId),
      reportDate
    );

    return res.json({
      success: true,
      branchId: Number(branchId),
      reportDate,
      previousBalances: balances,
    });
  } catch (error) {
    console.error("Get previous vehicle balance error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch previous vehicle balances.",
    });
  }
};

// GET /api/daily-vehicle-status/history
// Query: ?branchId=1&page=1&limit=20
const getReportHistory = async (req, res) => {
  try {
    const { branchId } = req.query;

    if (!validateBranchId(branchId)) {
      return res.status(400).json({
        success: false,
        message: "Valid branchId is required.",
      });
    }

    const allowedBranches = await getAllowedBranches(req.user);

    if (!checkBranchAccess(branchId, allowedBranches)) {
      return res.status(403).json({
        success: false,
        message: "You do not have access to this branch.",
      });
    }

    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    const offset = (page - 1) * limit;

    const [reports] = await pool.query(
      `SELECT
          r.id,
          r.branch_id,
          r.report_date,
          r.created_by,
          r.updated_by,
          r.created_at,
          r.updated_at
       FROM daily_vehicle_status_reports r
       WHERE r.branch_id = ?
       ORDER BY r.report_date DESC
       LIMIT ? OFFSET ?`,
      [branchId, limit, offset]
    );

    const [countRows] = await pool.query(
      `SELECT COUNT(*) AS total
       FROM daily_vehicle_status_reports
       WHERE branch_id = ?`,
      [branchId]
    );

    return res.json({
      success: true,
      reports,
      pagination: {
        page,
        limit,
        total: Number(countRows[0].total),
        totalPages: Math.ceil(Number(countRows[0].total) / limit),
      },
    });
  } catch (error) {
    console.error("Get vehicle report history error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch report history.",
    });
  }
};

// POST /api/daily-vehicle-status
const saveReport = async (req, res) => {
  let connection;

  try {
    const { branchId, date, details } = req.body;

    if (!validateBranchId(branchId)) {
      return res.status(400).json({
        success: false,
        message: "Valid branchId is required.",
      });
    }

    if (!isValidDate(date)) {
      return res.status(400).json({
        success: false,
        message: "Valid report date is required (YYYY-MM-DD).",
      });
    }

    const allowedBranches = await getAllowedBranches(req.user);

    if (!checkBranchAccess(branchId, allowedBranches)) {
      return res.status(403).json({
        success: false,
        message: "You do not have access to this branch.",
      });
    }

    if (!["admin", "manager"].includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: "You do not have permission to create reports.",
      });
    }

    if (req.user.role === "manager" && date !== getTodayDate()) {
      return res.status(403).json({
        success: false,
        message: "Managers can create reports only for today.",
      });
    }

    connection = await pool.getConnection();
    await connection.beginTransaction();

    const [existing] = await connection.query(
      `SELECT id
       FROM daily_vehicle_status_reports
       WHERE branch_id = ? AND report_date = ?
       FOR UPDATE`,
      [branchId, date]
    );

    if (existing.length) {
      await connection.rollback();

      return res.status(409).json({
        success: false,
        message: "A report already exists for this branch and date.",
      });
    }

    const previousBalances = await getPreviousBalances(
      connection,
      Number(branchId),
      date
    );

    const preparedDetails = prepareDetails(
      details,
      previousBalances,
      true
    );

    const [insertResult] = await connection.query(
      `INSERT INTO daily_vehicle_status_reports
       (branch_id, report_date, created_by)
       VALUES (?, ?, ?)`,
      [branchId, date, req.user.id]
    );

    const reportId = insertResult.insertId;

    for (const item of preparedDetails) {
      await connection.query(
        `INSERT INTO daily_vehicle_status_details
         (report_id, vehicle_category, opening_count, inflow_count, delivered_count)
         VALUES (?, ?, ?, ?, ?)`,
        [
          reportId,
          item.vehicle_category,
          item.opening_count,
          item.inflow_count,
          item.delivered_count,
        ]
      );
    }

    await connection.commit();

    return res.status(201).json({
      success: true,
      message: "Daily vehicle status report saved successfully.",
      reportId,
      branchId: Number(branchId),
      date,
      details: preparedDetails,
    });
  } catch (error) {
    if (connection) await connection.rollback();

    console.error("Save daily vehicle report error:", error);

    return res.status(500).json({
      success: false,
      message: error.message || "Failed to save vehicle status report.",
    });
  } finally {
    if (connection) connection.release();
  }
};

// PUT /api/daily-vehicle-status/:id

const updateReport = async (req, res) => {
  let connection;

  try {
    const reportId = Number(req.params.id);
    const { details } = req.body;

    if (!Number.isInteger(reportId) || reportId <= 0) {
      return res.status(400).json({
        success: false,
        message: "Invalid report ID.",
      });
    }

    if (!["admin", "manager"].includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: "You do not have permission to edit reports.",
      });
    }

    connection = await pool.getConnection();
    await connection.beginTransaction();

    // Format report_date as YYYY-MM-DD to avoid timezone mismatch.
    const [reports] = await connection.query(
      `SELECT
          id,
          branch_id,
          DATE_FORMAT(report_date, '%Y-%m-%d') AS report_date,
          created_by,
          updated_by,
          created_at,
          updated_at
       FROM daily_vehicle_status_reports
       WHERE id = ?
       FOR UPDATE`,
      [reportId]
    );

    if (!reports.length) {
      await connection.rollback();

      return res.status(404).json({
        success: false,
        message: "Report not found.",
      });
    }

    const report = reports[0];

    // Verify assigned branch access.
    const allowedBranches = await getAllowedBranches(req.user);

    if (!checkBranchAccess(report.branch_id, allowedBranches)) {
      await connection.rollback();

      return res.status(403).json({
        success: false,
        message: "You do not have access to this branch.",
      });
    }

    // Managers can edit only today's report.
    if (
      req.user.role === "manager" &&
      report.report_date !== getTodayDate()
    ) {
      await connection.rollback();

      return res.status(403).json({
        success: false,
        message: "Managers can edit only today's report.",
      });
    }

    // Get previous closing balances.
    const previousBalances = await getPreviousBalances(
      connection,
      report.branch_id,
      report.report_date
    );

    // Validate all five categories.
    const preparedDetails = prepareDetails(
      details,
      previousBalances,
      true
    );

    // Replace existing category details.
    await connection.query(
      `DELETE FROM daily_vehicle_status_details
       WHERE report_id = ?`,
      [reportId]
    );

    for (const item of preparedDetails) {
      await connection.query(
        `INSERT INTO daily_vehicle_status_details
         (
           report_id,
           vehicle_category,
           opening_count,
           inflow_count,
           delivered_count
         )
         VALUES (?, ?, ?, ?, ?)`,
        [
          reportId,
          item.vehicle_category,
          item.opening_count,
          item.inflow_count,
          item.delivered_count,
        ]
      );
    }

    await connection.query(
      `UPDATE daily_vehicle_status_reports
       SET updated_by = ?
       WHERE id = ?`,
      [req.user.id, reportId]
    );

    await connection.commit();

    return res.json({
      success: true,
      message: "Daily vehicle status report updated successfully.",
      reportId,
      date: report.report_date,
      details: preparedDetails,
    });

  } catch (error) {
    if (connection) await connection.rollback();

    console.error("Update daily vehicle report error:", error);

    return res.status(500).json({
      success: false,
      message: error.message || "Failed to update vehicle status report.",
    });

  } finally {
    if (connection) connection.release();
  }
};


// GET /api/daily-vehicle-status/all?date=2026-12-31
// Admin consolidated report for all active branches.
const getAllBranchReports = async (req, res) => {
  try {
    if (req.user.role !== "admin") {
      return res.status(403).json({
        success: false,
        message: "Only administrators can view the consolidated report.",
      });
    }

    const reportDate = req.query.date || getTodayDate();

    if (!isValidDate(reportDate)) {
      return res.status(400).json({
        success: false,
        message: "Invalid report date. Use YYYY-MM-DD.",
      });
    }

    const [rows] = await pool.query(
      `SELECT
          b.id AS branch_id,
          b.branch_name,
          r.id AS report_id,
          DATE_FORMAT(r.report_date, '%Y-%m-%d') AS report_date,
          d.vehicle_category,
          d.opening_count,
          d.inflow_count,
          d.delivered_count
       FROM branch_master b
       LEFT JOIN daily_vehicle_status_reports r
          ON r.branch_id = b.id
         AND r.report_date = ?
       LEFT JOIN daily_vehicle_status_details d
          ON d.report_id = r.id
       WHERE b.is_active = 1
       ORDER BY b.branch_name ASC,
          FIELD(d.vehicle_category, 'BEV', 'PV', 'CV', 'LMM', 'BS')`,
      [reportDate]
    );

    const branchMap = new Map();

    for (const row of rows) {
      if (!branchMap.has(row.branch_id)) {
        branchMap.set(row.branch_id, {
          branch_id: Number(row.branch_id),
          branch_name: row.branch_name,
          report_id: row.report_id ? Number(row.report_id) : null,
          report_date: row.report_date || reportDate,
          has_report: Boolean(row.report_id),
          details: VEHICLE_CATEGORIES.map((category) => ({
            vehicle_category: category,
            opening_count: 0,
            inflow_count: 0,
            total_count: 0,
            delivered_count: 0,
            balance_count: 0,
          })),
        });
      }

      if (row.vehicle_category) {
        const branch = branchMap.get(row.branch_id);
        const item = branch.details.find(
          (detail) => detail.vehicle_category === row.vehicle_category
        );

        if (item) {
          item.opening_count = Number(row.opening_count || 0);
          item.inflow_count = Number(row.inflow_count || 0);
          item.total_count =
            item.opening_count + item.inflow_count;
          item.delivered_count = Number(row.delivered_count || 0);
          item.balance_count =
            item.total_count - item.delivered_count;
        }
      }
    }

    const branches = Array.from(branchMap.values()).map((branch) => {
      const totals = branch.details.reduce(
        (sum, item) => ({
          opening_count: sum.opening_count + item.opening_count,
          inflow_count: sum.inflow_count + item.inflow_count,
          total_count: sum.total_count + item.total_count,
          delivered_count: sum.delivered_count + item.delivered_count,
          balance_count: sum.balance_count + item.balance_count,
        }),
        {
          opening_count: 0,
          inflow_count: 0,
          total_count: 0,
          delivered_count: 0,
          balance_count: 0,
        }
      );

      return {
        ...branch,
        totals,
      };
    });

    return res.json({
      success: true,
      date: reportDate,
      totalBranches: branches.length,
      submittedBranches: branches.filter((b) => b.has_report).length,
      pendingBranches: branches.filter((b) => !b.has_report).length,
      branches,
    });
  } catch (error) {
    console.error("Get all branch vehicle reports error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch consolidated vehicle reports.",
    });
  }
};



module.exports = {
getAssignedBranches,
  getReport,
  getPreviousBalance,
  getReportHistory,
  getAllBranchReports,
  saveReport,
  updateReport,
};