const { pool } = require("../config/db");

const formatCxm = (row) => ({
  id: row.id,
  cxmName: row.cxm_name,
  branchId: row.branch_id,
  branchName: row.branch_name,
  branchShort: row.branch_short || "",
  dmsName: row.dms_name,
  source: row.source,
  isActive: Number(row.is_active) === 1,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

const getCxms = async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT
        cx.id,
        cx.cxm_name,
        cx.branch_id,
        cx.source,
        cx.is_active,
        cx.created_at,
        cx.updated_at,
        bm.branch_name,
        bm.branch_short,
        bm.dms_name
      FROM cxm_master cx
      INNER JOIN branch_master bm ON bm.id = cx.branch_id
      ORDER BY bm.branch_name, cx.cxm_name
    `);

    const cxms = rows.map(formatCxm);

    return res.json({
      success: true,
      count: cxms.length,
      cxms,
    });
  } catch (error) {
    console.error("Get CXMs error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch CXMs.",
    });
  }
};

const createCxm = async (req, res) => {
  try {
    const cxmName = String(req.body.cxmName || "").trim();
    const branchId = Number(req.body.branchId);

    if (!cxmName || !Number.isInteger(branchId) || branchId <= 0) {
      return res.status(400).json({
        success: false,
        message: "CXM name and valid branch are required.",
      });
    }

    if (cxmName.length > 150) {
      return res.status(400).json({
        success: false,
        message: "CXM name cannot exceed 150 characters.",
      });
    }

    const [branches] = await pool.query(
      "SELECT id FROM branch_master WHERE id = ? LIMIT 1",
      [branchId]
    );

    if (!branches.length) {
      return res.status(404).json({
        success: false,
        message: "Branch not found.",
      });
    }

    const [result] = await pool.query(
      `INSERT INTO cxm_master
        (cxm_name, branch_id, source, is_active)
       VALUES (?, ?, 'manual', 1)`,
      [cxmName, branchId]
    );

    const [rows] = await pool.query(
      `SELECT cx.*, bm.branch_name, bm.branch_short, bm.dms_name
       FROM cxm_master cx
       INNER JOIN branch_master bm ON bm.id = cx.branch_id
       WHERE cx.id = ?`,
      [result.insertId]
    );

    return res.status(201).json({
      success: true,
      message: "CXM created successfully.",
      cxm: formatCxm(rows[0]),
    });
  } catch (error) {
    console.error("Create CXM error:", error);

    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({
        success: false,
        message: "This CXM already exists in the selected branch.",
      });
    }

    return res.status(500).json({
      success: false,
      message: "Failed to create CXM.",
    });
  }
};

const updateCxm = async (req, res) => {
  try {
    const id = Number(req.params.id);
    const cxmName = String(req.body.cxmName || "").trim();
    const branchId = Number(req.body.branchId);

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        success: false,
        message: "Invalid CXM ID.",
      });
    }

    if (!cxmName || !Number.isInteger(branchId) || branchId <= 0) {
      return res.status(400).json({
        success: false,
        message: "CXM name and valid branch are required.",
      });
    }

    if (cxmName.length > 150) {
      return res.status(400).json({
        success: false,
        message: "CXM name cannot exceed 150 characters.",
      });
    }

    const [existing] = await pool.query(
      "SELECT id FROM cxm_master WHERE id = ? LIMIT 1",
      [id]
    );

    if (!existing.length) {
      return res.status(404).json({
        success: false,
        message: "CXM not found.",
      });
    }

    const [branches] = await pool.query(
      "SELECT id FROM branch_master WHERE id = ? LIMIT 1",
      [branchId]
    );

    if (!branches.length) {
      return res.status(404).json({
        success: false,
        message: "Branch not found.",
      });
    }

    await pool.query(
      `UPDATE cxm_master
       SET cxm_name = ?, branch_id = ?
       WHERE id = ?`,
      [cxmName, branchId, id]
    );

    const [rows] = await pool.query(
      `SELECT cx.*, bm.branch_name, bm.branch_short, bm.dms_name
       FROM cxm_master cx
       INNER JOIN branch_master bm ON bm.id = cx.branch_id
       WHERE cx.id = ?`,
      [id]
    );

    return res.json({
      success: true,
      message: "CXM updated successfully.",
      cxm: formatCxm(rows[0]),
    });
  } catch (error) {
    console.error("Update CXM error:", error);

    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({
        success: false,
        message: "This CXM already exists in the selected branch.",
      });
    }

    return res.status(500).json({
      success: false,
      message: "Failed to update CXM.",
    });
  }
};

const updateCxmStatus = async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { isActive } = req.body;

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        success: false,
        message: "Invalid CXM ID.",
      });
    }

    if (typeof isActive !== "boolean") {
      return res.status(400).json({
        success: false,
        message: "isActive must be true or false.",
      });
    }

    const [result] = await pool.query(
      "UPDATE cxm_master SET is_active = ? WHERE id = ?",
      [isActive ? 1 : 0, id]
    );

    if (!result.affectedRows) {
      return res.status(404).json({
        success: false,
        message: "CXM not found.",
      });
    }

    return res.json({
      success: true,
      message: `CXM ${isActive ? "activated" : "deactivated"} successfully.`,
      status: isActive ? "active" : "inactive",
    });
  } catch (error) {
    console.error("Update CXM status error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to update CXM status.",
    });
  }
};

module.exports = {
  getCxms,
  createCxm,
  updateCxm,
  updateCxmStatus,
};