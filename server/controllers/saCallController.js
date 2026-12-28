const { pool } = require("../config/db");

const allowedCallStatuses = ["Closed", "Complaint", "Follow-up"];

const canManagerAccessCase = async (managerId, chassisNumber) => {
  const [branches] = await pool.query(
    `SELECT uba.branch_id
     FROM user_branch_access uba
     INNER JOIN branch_master b ON b.id = uba.branch_id
     WHERE uba.user_id = ? AND b.is_active = 1`,
    [managerId],
  );
  const branchIds = branches.map((row) => Number(row.branch_id));
  if (!branchIds.length) return false;
  const placeholders = branchIds.map(() => "?").join(",");
  const [rows] = await pool.query(
    `SELECT 1
     FROM chassis_call_cases c
     INNER JOIN chassis_call_case_users cu ON cu.case_id = c.id
     INNER JOIN users u ON u.id = cu.user_id
     WHERE c.chassis_number = ? AND u.branch_id IN (${placeholders})
     LIMIT 1`,
    [chassisNumber, ...branchIds],
  );
  return rows.length > 0;
};

const getSAStatuses = async (req, res) => {
  try {
    const [statuses] = await pool.query(
      `SELECT id, status_name, is_active FROM sa_call_statuses
       WHERE is_active = 1 ORDER BY status_name`,
    );
    res.json({ success: true, statuses });
  } catch (error) {
    console.error("Get SA statuses error:", error);
    res
      .status(500)
      .json({ success: false, message: "Unable to load SA statuses" });
  }
};

const getSASubstatuses = async (req, res) => {
  try {
    const [substatuses] = await pool.query(
      `SELECT id, status_id, substatus_name, is_active
       FROM sa_call_substatuses WHERE status_id = ? AND is_active = 1
       ORDER BY substatus_name`,
      [req.params.id],
    );
    res.json({ success: true, substatuses });
  } catch (error) {
    console.error("Get SA substatuses error:", error);
    res
      .status(500)
      .json({ success: false, message: "Unable to load SA substatuses" });
  }
};

const getAdminSAStatuses = async (req, res) => {
  try {
    const [[statuses], [substatuses]] = await Promise.all([
      pool.query(
        `SELECT id, status_name, is_active, created_at FROM sa_call_statuses ORDER BY status_name`,
      ),
      pool.query(
        `SELECT id, status_id, substatus_name, is_active, created_at FROM sa_call_substatuses ORDER BY substatus_name`,
      ),
    ]);
    res.json({ success: true, statuses, substatuses });
  } catch (error) {
    console.error("Get admin SA statuses error:", error);
    res
      .status(500)
      .json({ success: false, message: "Unable to load SA status management" });
  }
};

const createSAStatus = async (req, res) => {
  try {
    const name = String(req.body.statusName || "").trim();
    if (!name)
      return res
        .status(400)
        .json({ success: false, message: "SA status name is required" });
    const [existing] = await pool.query(
      `SELECT id FROM sa_call_statuses WHERE LOWER(status_name) = LOWER(?) LIMIT 1`,
      [name],
    );
    if (existing.length)
      return res
        .status(409)
        .json({ success: false, message: "This SA status already exists" });
    const [result] = await pool.query(
      `INSERT INTO sa_call_statuses (status_name, created_by) VALUES (?, ?)`,
      [name, String(req.user.id)],
    );
    res.status(201).json({
      success: true,
      message: "SA status created",
      status: { id: result.insertId, status_name: name },
    });
  } catch (error) {
    console.error("Create SA status error:", error);
    res
      .status(500)
      .json({ success: false, message: "Unable to create SA status" });
  }
};

const updateSAStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { statusName, isActive } = req.body;
    if (statusName === undefined && isActive === undefined)
      return res
        .status(400)
        .json({ success: false, message: "Nothing to update" });
    const [rows] = await pool.query(
      `SELECT id FROM sa_call_statuses WHERE id = ?`,
      [id],
    );
    if (!rows.length)
      return res
        .status(404)
        .json({ success: false, message: "SA status not found" });
    const updates = [];
    const values = [];
    if (statusName !== undefined) {
      const name = String(statusName).trim();
      if (!name)
        return res
          .status(400)
          .json({ success: false, message: "Status name cannot be empty" });
      const [duplicate] = await pool.query(
        `SELECT id FROM sa_call_statuses WHERE LOWER(status_name) = LOWER(?) AND id <> ? LIMIT 1`,
        [name, id],
      );
      if (duplicate.length)
        return res
          .status(409)
          .json({ success: false, message: "This SA status already exists" });
      updates.push("status_name = ?");
      values.push(name);
    }
    if (isActive !== undefined) {
      if (![0, 1, true, false].includes(isActive))
        return res
          .status(400)
          .json({ success: false, message: "Invalid active status" });
      updates.push("is_active = ?");
      values.push(isActive ? 1 : 0);
    }
    await pool.query(
      `UPDATE sa_call_statuses SET ${updates.join(", ")} WHERE id = ?`,
      [...values, id],
    );
    res.json({ success: true, message: "SA status updated" });
  } catch (error) {
    console.error("Update SA status error:", error);
    res
      .status(500)
      .json({ success: false, message: "Unable to update SA status" });
  }
};

const createSASubstatus = async (req, res) => {
  try {
    const statusId = Number(req.body.statusId);
    const name = String(req.body.substatusName || "").trim();
    if (!Number.isInteger(statusId) || statusId <= 0 || !name)
      return res.status(400).json({
        success: false,
        message: "Status and substatus name are required",
      });
    const [statuses] = await pool.query(
      `SELECT id FROM sa_call_statuses WHERE id = ? AND is_active = 1`,
      [statusId],
    );
    if (!statuses.length)
      return res
        .status(400)
        .json({ success: false, message: "Active SA status not found" });
    const [existing] = await pool.query(
      `SELECT id FROM sa_call_substatuses WHERE status_id = ? AND LOWER(substatus_name) = LOWER(?) LIMIT 1`,
      [statusId, name],
    );
    if (existing.length)
      return res
        .status(409)
        .json({ success: false, message: "This SA substatus already exists" });
    const [result] = await pool.query(
      `INSERT INTO sa_call_substatuses (status_id, substatus_name, created_by) VALUES (?, ?, ?)`,
      [statusId, name, String(req.user.id)],
    );
    res.status(201).json({
      success: true,
      message: "SA substatus created",
      substatus: {
        id: result.insertId,
        status_id: statusId,
        substatus_name: name,
      },
    });
  } catch (error) {
    console.error("Create SA substatus error:", error);
    res
      .status(500)
      .json({ success: false, message: "Unable to create SA substatus" });
  }
};

const updateSASubstatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { substatusName, isActive } = req.body;
    const [rows] = await pool.query(
      `SELECT id, status_id FROM sa_call_substatuses WHERE id = ?`,
      [id],
    );
    if (!rows.length)
      return res
        .status(404)
        .json({ success: false, message: "SA substatus not found" });
    if (substatusName === undefined && isActive === undefined)
      return res
        .status(400)
        .json({ success: false, message: "Nothing to update" });
    const updates = [];
    const values = [];
    if (substatusName !== undefined) {
      const name = String(substatusName).trim();
      if (!name)
        return res
          .status(400)
          .json({ success: false, message: "Substatus name cannot be empty" });
      const [duplicate] = await pool.query(
        `SELECT id FROM sa_call_substatuses WHERE status_id = ? AND LOWER(substatus_name) = LOWER(?) AND id <> ? LIMIT 1`,
        [rows[0].status_id, name, id],
      );
      if (duplicate.length)
        return res.status(409).json({
          success: false,
          message: "This SA substatus already exists",
        });
      updates.push("substatus_name = ?");
      values.push(name);
    }
    if (isActive !== undefined) {
      if (![0, 1, true, false].includes(isActive))
        return res
          .status(400)
          .json({ success: false, message: "Invalid active status" });
      updates.push("is_active = ?");
      values.push(isActive ? 1 : 0);
    }
    await pool.query(
      `UPDATE sa_call_substatuses SET ${updates.join(", ")} WHERE id = ?`,
      [...values, id],
    );
    res.json({ success: true, message: "SA substatus updated" });
  } catch (error) {
    console.error("Update SA substatus error:", error);
    res
      .status(500)
      .json({ success: false, message: "Unable to update SA substatus" });
  }
};

const getSACall = async (req, res) => {
  try {
    const chassisNumber = String(req.params.chassisNumber || "")
      .trim()
      .toUpperCase();
    if (
      req.user.role === "manager" &&
      !(await canManagerAccessCase(req.user.id, chassisNumber))
    ) {
      return res.status(403).json({
        success: false,
        message: "You do not have access to this record",
      });
    }
    const [rows] = await pool.query(
      `SELECT sa.id, sa.case_id, sa.chassis_number, sa.status_id, sa.substatus_id,
              s.status_name, ss.substatus_name, sa.call_status,
              DATE_FORMAT(sa.contact_date, '%Y-%m-%d') AS contact_date,
              DATE_FORMAT(sa.followup_date, '%Y-%m-%d') AS followup_date,
              DATE_FORMAT(sa.booking_date, '%Y-%m-%d') AS booking_date,
              sa.phone_number, sa.pincode, sa.present_district, sa.sa_remarks,
              sa.updated_by, sa.updated_by_name, sa.created_at, sa.updated_at
       FROM chassis_sa_calls sa
       LEFT JOIN sa_call_statuses s ON s.id = sa.status_id
       LEFT JOIN sa_call_substatuses ss ON ss.id = sa.substatus_id
       WHERE sa.chassis_number = ? LIMIT 1`,
      [chassisNumber],
    );
    res.json({ success: true, saCall: rows[0] || null });
  } catch (error) {
    console.error("Get SA Call error:", error);
    res.status(500).json({ success: false, message: "Unable to load SA Call" });
  }
};

const saveSACall = async (req, res) => {
  let connection;
  let transactionStarted = false;
  try {
    const chassisNumber = String(req.params.chassisNumber || "")
      .trim()
      .toUpperCase();
    const statusId = req.body.statusId ? Number(req.body.statusId) : null;
    const substatusId = req.body.substatusId
      ? Number(req.body.substatusId)
      : null;
    const callStatus = String(req.body.callStatus || "").trim();
    const contactDate = req.body.contactDate || null;
    const followupDate = req.body.followupDate || null;
    const bookingDate = req.body.bookingDate || null;
    const phoneNumber =
      String(req.body.phoneNumber || "").replace(/\D/g, "") || null;
    const pincode = String(req.body.pincode || "").replace(/\D/g, "") || null;
    const presentDistrict =
      String(req.body.presentDistrict || "").trim() || null;

    const allowedDistricts = [
      "Thiruvananthapuram",
      "Kollam",
      "Pathanamthitta",
      "Alappuzha",
      "Kottayam",
      "Idukki",
      "Ernakulam",
      "Thrissur",
      "Palakkad",
      "Malappuram",
      "Kozhikode",
      "Wayanad",
      "Kannur",
      "Kasaragod",
      "Other State",
    ];

    if (presentDistrict && !allowedDistricts.includes(presentDistrict)) {
      return res.status(400).json({
        success: false,
        message: "Invalid present district",
      });
    }

    const saRemarks = String(req.body.saRemarks || "").trim() || null;

    if (!chassisNumber)
      return res
        .status(400)
        .json({ success: false, message: "Chassis number is required" });
    if (!allowedCallStatuses.includes(callStatus))
      return res
        .status(400)
        .json({ success: false, message: "Select a valid SA Call status" });
    if (substatusId && !statusId)
      return res.status(400).json({
        success: false,
        message: "Select SA Status before SA Substatus",
      });
    if (statusId !== null && (!Number.isInteger(statusId) || statusId <= 0))
      return res
        .status(400)
        .json({ success: false, message: "Invalid SA status" });
    if (
      substatusId !== null &&
      (!Number.isInteger(substatusId) || substatusId <= 0)
    )
      return res
        .status(400)
        .json({ success: false, message: "Invalid SA substatus" });
    if (phoneNumber && !/^\d{10}$/.test(phoneNumber))
      return res.status(400).json({
        success: false,
        message: "Phone number must contain exactly 10 digits",
      });
    if (pincode && !/^\d{6}$/.test(pincode))
      return res.status(400).json({
        success: false,
        message: "Pincode must contain exactly 6 digits",
      });
    const validDate = (value) => {
      if (value === null) return true;
      if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
        return false;
      const [y, m, d] = value.split("-").map(Number);
      const date = new Date(Date.UTC(y, m - 1, d));
      return (
        date.getUTCFullYear() === y &&
        date.getUTCMonth() === m - 1 &&
        date.getUTCDate() === d
      );
    };
    if (
      !validDate(contactDate) ||
      !validDate(followupDate) ||
      !validDate(bookingDate)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid contact, follow-up or booking date",
      });
    }
    if (callStatus === "Follow-up" && !followupDate)
      return res.status(400).json({
        success: false,
        message: "Follow-up date is required for Follow-up status",
      });

    connection = await pool.getConnection();
    await connection.beginTransaction();
    transactionStarted = true;

    if (
      req.user.role === "manager" &&
      !(await canManagerAccessCase(req.user.id, chassisNumber))
    ) {
      await connection.rollback();
      transactionStarted = false;
      return res.status(403).json({
        success: false,
        message: "You do not have access to this record",
      });
    }

    if (statusId !== null) {
      const [rows] = await connection.query(
        `SELECT id FROM sa_call_statuses WHERE id = ? AND is_active = 1`,
        [statusId],
      );
      if (!rows.length) {
        await connection.rollback();
        transactionStarted = false;
        return res.status(400).json({
          success: false,
          message: "Selected SA status is inactive or invalid",
        });
      }
    }
    if (substatusId !== null) {
      const [rows] = await connection.query(
        `SELECT id FROM sa_call_substatuses WHERE id = ? AND status_id = ? AND is_active = 1`,
        [substatusId, statusId],
      );
      if (!rows.length) {
        await connection.rollback();
        transactionStarted = false;
        return res.status(400).json({
          success: false,
          message: "Selected SA substatus is invalid",
        });
      }
    }

    await connection.query(
      `INSERT IGNORE INTO chassis_call_cases (chassis_number) VALUES (?)`,
      [chassisNumber],
    );
    const [parents] = await connection.query(
      `SELECT id FROM chassis_call_cases WHERE chassis_number = ? LIMIT 1 FOR UPDATE`,
      [chassisNumber],
    );
    if (!parents.length)
      throw new Error("Unable to create shared chassis history parent");
    const caseId = parents[0].id;

    await connection.query(
      `INSERT IGNORE INTO chassis_sa_calls (case_id, chassis_number) VALUES (?, ?)`,
      [caseId, chassisNumber],
    );
    const [existingRows] = await connection.query(
      `SELECT sa.*, s.status_name, ss.substatus_name,
              DATE_FORMAT(sa.contact_date, '%Y-%m-%d') AS old_contact_date,
              DATE_FORMAT(sa.followup_date, '%Y-%m-%d') AS old_followup_date,
              DATE_FORMAT(sa.booking_date, '%Y-%m-%d') AS old_booking_date
       FROM chassis_sa_calls sa
       LEFT JOIN sa_call_statuses s ON s.id = sa.status_id
       LEFT JOIN sa_call_substatuses ss ON ss.id = sa.substatus_id
       WHERE sa.chassis_number = ? LIMIT 1 FOR UPDATE`,
      [chassisNumber],
    );
    const old = existingRows[0];
    const [[statusRow]] = statusId
      ? await connection.query(
        `SELECT status_name FROM sa_call_statuses WHERE id = ?`,
        [statusId],
      )
      : [[{ status_name: null }]];
    const [[substatusRow]] = substatusId
      ? await connection.query(
        `SELECT substatus_name FROM sa_call_substatuses WHERE id = ?`,
        [substatusId],
      )
      : [[{ substatus_name: null }]];

    const oldValues = {
      status: old.status_name || null,
      substatus: old.substatus_name || null,
      callStatus: old.call_status || null,
      contactDate: old.old_contact_date || null,
      followupDate: old.old_followup_date || null,
      bookingDate: old.old_booking_date || null,
      phoneNumber: old.phone_number || null,
      pincode: old.pincode || null,
      presentDistrict: old.present_district || null,
      saRemarks: old.sa_remarks || null,
    };
    const newValues = {
      status: statusRow?.status_name || null,
      substatus: substatusRow?.substatus_name || null,
      callStatus,
      contactDate,
      followupDate,
      bookingDate,
      phoneNumber,
      pincode,
      presentDistrict,
      saRemarks,
    };
    const changedFields = [];
    if (old.status_id !== statusId) changedFields.push("saStatus");
    if (old.substatus_id !== substatusId) changedFields.push("saSubstatus");
    for (const key of [
      "callStatus",
      "contactDate",
      "followupDate",
      "bookingDate",
      "phoneNumber",
      "pincode",
      "presentDistrict",
      "saRemarks",
    ]) {
      if (oldValues[key] !== newValues[key]) changedFields.push(key);
    }

    const updatedBy = String(req.user.id);
    const updatedByName = req.user.name || req.user.fullName || "Unknown";
    await connection.query(
      `UPDATE chassis_sa_calls
   SET status_id = ?, substatus_id = ?, call_status = ?, contact_date = ?,
       followup_date = ?, booking_date = ?, phone_number = ?, pincode = ?,
       present_district = ?, sa_remarks = ?,
       updated_by = ?, updated_by_name = ?, updated_at = CURRENT_TIMESTAMP
   WHERE id = ?`,
      [
        statusId,
        substatusId,
        callStatus,
        contactDate,
        followupDate,
        bookingDate,
        phoneNumber,
        pincode,
        presentDistrict,
        saRemarks,
        updatedBy,
        updatedByName,
        old.id,
      ],
    );
    await connection.query(
      `INSERT INTO chassis_call_case_users (case_id, user_id)
       VALUES (?, ?) ON DUPLICATE KEY UPDATE last_updated_at = CURRENT_TIMESTAMP`,
      [caseId, Number(req.user.id)],
    );

    if (changedFields.length) {
      await connection.query(
        `INSERT INTO chassis_call_history (
          case_id, chassis_number, call_type,
          old_status, new_status, old_substatus, new_substatus,
          old_call_status, new_call_status,
          old_contact_date, new_contact_date, old_followup_date, new_followup_date, old_booking_date, new_booking_date,
          old_phone_number, new_phone_number, old_pincode, new_pincode, old_present_district, new_present_district,
          old_sa_remarks, new_sa_remarks, changed_fields, updated_by, updated_by_name
        ) VALUES (?, ?, 'SA', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          caseId,
          chassisNumber,
          oldValues.status,
          newValues.status,
          oldValues.substatus,
          newValues.substatus,
          oldValues.callStatus,
          newValues.callStatus,
          oldValues.contactDate,
          newValues.contactDate,
          oldValues.followupDate,
          newValues.followupDate,
          oldValues.bookingDate,
          newValues.bookingDate,
          oldValues.phoneNumber,
          newValues.phoneNumber,
          oldValues.pincode,
          newValues.pincode,
          oldValues.presentDistrict,
          newValues.presentDistrict,
          oldValues.saRemarks,
          newValues.saRemarks,
          JSON.stringify(changedFields),
          updatedBy,
          updatedByName,
        ],
      );
    }

    await connection.commit();
    transactionStarted = false;
    res.json({
      success: true,
      message: "SA Call saved successfully",
      changedFields,
    });
  } catch (error) {
    if (connection && transactionStarted) await connection.rollback();
    console.error("Save SA Call error:", error);
    res.status(500).json({ success: false, message: "Unable to save SA Call" });
  } finally {
    if (connection) connection.release();
  }
};

module.exports = {
  getSAStatuses,
  getSASubstatuses,
  getAdminSAStatuses,
  createSAStatus,
  updateSAStatus,
  createSASubstatus,
  updateSASubstatus,
  getSACall,
  saveSACall,
};
