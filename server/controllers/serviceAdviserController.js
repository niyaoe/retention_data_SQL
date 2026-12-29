
const { pool } = require("../config/db");

// ========================================
// FORMAT SERVICE ADVISER
// ========================================

const formatAdviser = (row) => ({
  id: row.id,
  adviserName: row.adviser_name,
  branchId: row.branch_id,
  branchName: row.branch_name,
  branchShort: row.branch_short || "",
  dmsName: row.dms_name,
  source: row.source,
  isActive: Number(row.is_active) === 1,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

// ========================================
// GET ALL SERVICE ADVISERS
// ========================================

const getServiceAdvisers = async (req, res) => {
  try {
    const [rows] = await pool.query(`
  SELECT
    sa.id,
    sa.adviser_name,
    sa.branch_id,
    sa.source,
    sa.is_active,
    sa.created_at,
    sa.updated_at,
    bm.branch_name,
    bm.branch_short,
    bm.dms_name
  FROM service_advisers sa
  INNER JOIN branch_master bm
    ON bm.id = sa.branch_id
  ORDER BY bm.branch_name ASC, sa.adviser_name ASC
`);
    const advisers = rows.map(formatAdviser);

    return res.status(200).json({
      success: true,
      count: advisers.length,
      advisers,
    });
  } catch (error) {
    console.error("Get service advisers error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch service advisers.",
    });
  }
};

// ========================================
// CREATE SERVICE ADVISER
// ========================================

const createServiceAdviser = async (req, res) => {
  try {
    const adviserName = String(req.body.adviserName || "").trim();
    const branchId = Number(req.body.branchId);

    if (!adviserName || !branchId) {
      return res.status(400).json({
        success: false,
        message: "Service adviser name and branch are required.",
      });
    }

    if (!Number.isInteger(branchId) || branchId <= 0) {
      return res.status(400).json({
        success: false,
        message: "Invalid branch ID.",
      });
    }

    if (adviserName.length > 150) {
      return res.status(400).json({
        success: false,
        message: "Adviser name cannot exceed 150 characters.",
      });
    }

    const [branches] = await pool.query(
      `SELECT id FROM branch_master WHERE id = ? LIMIT 1`,
      [branchId]
    );

    if (!branches.length) {
      return res.status(404).json({
        success: false,
        message: "Branch not found.",
      });
    }

    const [result] = await pool.query(
      `
        INSERT INTO service_advisers
          (adviser_name, branch_id, source, is_active)
        VALUES (?, ?, 'manual', 1)
      `,
      [adviserName, branchId]
    );

    const [rows] = await pool.query(
      `
        SELECT
          sa.*,
          bm.branch_name,
          bm.dms_name
        FROM service_advisers sa
        INNER JOIN branch_master bm ON bm.id = sa.branch_id
        WHERE sa.id = ?
      `,
      [result.insertId]
    );

    return res.status(201).json({
      success: true,
      message: "Service adviser created successfully.",
      adviser: formatAdviser(rows[0]),
    });
  } catch (error) {
    console.error("Create service adviser error:", error);

    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({
        success: false,
        message: "This service adviser already exists in the selected branch.",
      });
    }

    return res.status(500).json({
      success: false,
      message: "Failed to create service adviser.",
    });
  }
};

// ========================================
// UPDATE SERVICE ADVISER
// ========================================

const updateServiceAdviser = async (req, res) => {
  try {
    const adviserId = Number(req.params.id);
    const adviserName = String(req.body.adviserName || "").trim();
    const branchId = Number(req.body.branchId);

    if (!Number.isInteger(adviserId) || adviserId <= 0) {
      return res.status(400).json({
        success: false,
        message: "Invalid adviser ID.",
      });
    }

    if (!adviserName || !branchId) {
      return res.status(400).json({
        success: false,
        message: "Service adviser name and branch are required.",
      });
    }

    if (!Number.isInteger(branchId) || branchId <= 0) {
      return res.status(400).json({
        success: false,
        message: "Invalid branch ID.",
      });
    }

    if (adviserName.length > 150) {
      return res.status(400).json({
        success: false,
        message: "Adviser name cannot exceed 150 characters.",
      });
    }

    const [existing] = await pool.query(
      `SELECT id FROM service_advisers WHERE id = ? LIMIT 1`,
      [adviserId]
    );

    if (!existing.length) {
      return res.status(404).json({
        success: false,
        message: "Service adviser not found.",
      });
    }

    const [branches] = await pool.query(
      `SELECT id FROM branch_master WHERE id = ? LIMIT 1`,
      [branchId]
    );

    if (!branches.length) {
      return res.status(404).json({
        success: false,
        message: "Branch not found.",
      });
    }

    await pool.query(
      `
        UPDATE service_advisers
        SET adviser_name = ?,
            branch_id = ?
        WHERE id = ?
      `,
      [adviserName, branchId, adviserId]
    );

    const [rows] = await pool.query(
      `
        SELECT
          sa.*,
          bm.branch_name,
          bm.dms_name
        FROM service_advisers sa
        INNER JOIN branch_master bm ON bm.id = sa.branch_id
        WHERE sa.id = ?
      `,
      [adviserId]
    );

    return res.status(200).json({
      success: true,
      message: "Service adviser updated successfully.",
      adviser: formatAdviser(rows[0]),
    });
  } catch (error) {
    console.error("Update service adviser error:", error);

    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({
        success: false,
        message: "This service adviser already exists in the selected branch.",
      });
    }

    return res.status(500).json({
      success: false,
      message: "Failed to update service adviser.",
    });
  }
};

// ========================================
// ACTIVATE / DEACTIVATE SERVICE ADVISER
// ========================================

const updateServiceAdviserStatus = async (req, res) => {
  try {
    const adviserId = Number(req.params.id);
    const isActive = req.body.isActive;

    if (!Number.isInteger(adviserId) || adviserId <= 0) {
      return res.status(400).json({
        success: false,
        message: "Invalid adviser ID.",
      });
    }

    if (typeof isActive !== "boolean") {
      return res.status(400).json({
        success: false,
        message: "isActive must be true or false.",
      });
    }

    const [result] = await pool.query(
      `
        UPDATE service_advisers
        SET is_active = ?
        WHERE id = ?
      `,
      [isActive ? 1 : 0, adviserId]
    );

    if (!result.affectedRows) {
      return res.status(404).json({
        success: false,
        message: "Service adviser not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: `Service adviser ${isActive ? "activated" : "deactivated"
        } successfully.`,
      status: isActive ? "active" : "inactive",
    });
  } catch (error) {
    console.error("Update service adviser status error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to update service adviser status.",
    });
  }
};

// ========================================
// SYNC SERVICE ADVISERS FROM SERVICE DATA
// ========================================

const syncServiceAdvisers = async (req, res) => {
  let connection;

  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();

    // Match dealer_location to branch_master.dms_name.
    // Only non-empty adviser names and valid branch mappings are used.
    const [result] = await connection.query(`
      INSERT INTO service_advisers (
        adviser_name,
        branch_id,
        source,
        is_active
      )
      SELECT DISTINCT
        TRIM(ro.ro_service_advisor),
        bm.id,
        'service_data',
        1
      FROM ro_master_combined ro
      INNER JOIN branch_master bm
        ON UPPER(TRIM(bm.dms_name)) =
           UPPER(TRIM(ro.dealer_location))
      WHERE ro.ro_service_advisor IS NOT NULL
        AND TRIM(ro.ro_service_advisor) <> ''
        AND ro.dealer_location IS NOT NULL
        AND TRIM(ro.dealer_location) <> ''
      ON DUPLICATE KEY UPDATE
        id = service_advisers.id
    `);

    await connection.commit();

    return res.status(200).json({
      success: true,
      message: "Service adviser sync completed successfully.",
      inserted: result.affectedRows,
    });
  } catch (error) {
    if (connection) {
      await connection.rollback();
    }

    console.error("Sync service advisers error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to sync service advisers.",
      error: error.message,
    });
  } finally {
    if (connection) {
      connection.release();
    }
  }
};

module.exports = {
  getServiceAdvisers,
  createServiceAdviser,
  updateServiceAdviser,
  updateServiceAdviserStatus,
  syncServiceAdvisers,
};
