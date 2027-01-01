
const { pool } = require("../config/db");

const SERVICE_TYPE_OPTIONS = [
  "1S FREE SERVICE",
  "1ST FREE SERVICE",
  "2nd Free Service",
  "2ND FREE SERVICE",
  "3RD FREE SERVICE",
  "4TH FREE SERVICE",
  "Accessories",
  "Accident",
  "ACCIDENTAL",
  "BODY BUILDING",
  "Bodyshop",
  "CERAMIC",
  "Free",
  "Paid",
  "PAID SERVICE",
  "PANEL REPAIR",
  "PDI SERVICE",
  "PMS",
  "RUNNING REPAIR",
  "Sales Accessories",
  "Service Accessories",
  "SERVICE ACTION",
  "UPDATION",
];

const getUserBranches = (user) => {
  if (user.role === "admin") return [];

  if (Array.isArray(user.branches) && user.branches.length) {
    return user.branches
      .map((branch) => String(branch.branchName || "").trim())
      .filter(Boolean);
  }

  if (user.branchId?.branchName) {
    return [String(user.branchId.branchName).trim()];
  }

  return [];
};

const getAllowedBranches = async (user) => {
  if (user.role === "admin") {
    const [rows] = await pool.query(`
      SELECT branch_name
      FROM branch_master
      WHERE is_active = 1
        AND branch_name IS NOT NULL
        AND TRIM(branch_name) <> ''
      ORDER BY branch_name
    `);

    return rows.map((row) => row.branch_name);
  }

  return getUserBranches(user);
};

const hasBranchAccess = (user, branch) => {
  if (user.role === "admin") return true;

  return getUserBranches(user).some(
    (allowed) =>
      allowed.toLowerCase() === String(branch || "").trim().toLowerCase()
  );
};

const getReceptionOptions = async (req, res) => {
  try {
    const [models] = await pool.query(`
      SELECT model_group, sub_segment
      FROM model_master
      WHERE is_active = 1
      ORDER BY model_group
    `);

    const branches = await getAllowedBranches(req.user);

    const [existingTypes] = await pool.query(`
      SELECT DISTINCT service_type
      FROM reception_tracker
      WHERE service_type IS NOT NULL
        AND TRIM(service_type) <> ''
      ORDER BY service_type
    `);

    const serviceTypes = [
      ...new Set([
        ...SERVICE_TYPE_OPTIONS,
        ...existingTypes.map((row) => row.service_type),
      ]),
    ].sort((a, b) => a.localeCompare(b));

    return res.json({
      success: true,
      models,
      branches,
      serviceTypes,
      visitTypes: ["Appointment", "Walking", "Breakdown"],
    });
  } catch (error) {
    console.error("Reception options error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to load Reception Tracker options",
    });
  }
};

const getReceptionRecords = async (req, res) => {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(
      100,
      Math.max(1, Number.parseInt(req.query.limit, 10) || 25)
    );
    const offset = (page - 1) * limit;

    const search = String(req.query.search || "").trim();
    const fromDate = String(req.query.fromDate || "").trim();
    const toDate = String(req.query.toDate || "").trim();
    const branch = String(req.query.branch || "").trim();

    const conditions = [];
    const params = [];

    if (req.user.role !== "admin") {
      const branches = getUserBranches(req.user);

      if (!branches.length) {
        return res.json({
          success: true,
          records: [],
          pagination: { total: 0, page, limit, totalPages: 0 },
        });
      }

      conditions.push(`branch IN (${branches.map(() => "?").join(",")})`);
      params.push(...branches);
    } else if (branch) {
      conditions.push("branch = ?");
      params.push(branch);
    }

    if (search) {
      conditions.push(`
        (
          vehicle_num LIKE ?
          OR customer_name LIKE ?
          OR mobile_number LIKE ?
          OR model LIKE ?
          OR ro_number LIKE ?
          OR service_advisor LIKE ?
          OR cxm LIKE ?
          OR branch LIKE ?
        )
      `);

      const term = `%${search}%`;
      params.push(term, term, term, term, term, term, term, term);
    }

    if (fromDate) {
      conditions.push("date_in >= ?");
      params.push(fromDate);
    }

    if (toDate) {
      conditions.push("date_in <= ?");
      params.push(toDate);
    }

    const whereClause = conditions.length
      ? `WHERE ${conditions.join(" AND ")}`
      : "";

    const [countRows] = await pool.query(
      `SELECT COUNT(*) AS total
       FROM reception_tracker
       ${whereClause}`,
      params
    );

    const total = Number(countRows[0].total);

    const [records] = await pool.query(
      `
        SELECT
          id,
          branch,
          customer_name,
          DATE_FORMAT(date_in, '%Y-%m-%d') AS date_in,
          time_in,
          mobile_number,
          model,
          sub_segment,
          remarks,
          ro_number,
          DATE_FORMAT(ro_open_date, '%Y-%m-%d') AS ro_open_date,
          DATE_FORMAT(rsa_expiry_date, '%Y-%m-%d') AS rsa_expiry_date,
DATE_FORMAT(shield_expiry_date, '%Y-%m-%d') AS shield_expiry_date,
chassis_number,
DATE_FORMAT(delivery_date, '%Y-%m-%d') AS delivery_date,
          service_advisor,
          cxm,
          service_type,
          visit_type,
          vehicle_num,
          created_at,
          updated_at
        FROM reception_tracker
        ${whereClause}
        ORDER BY date_in DESC, time_in DESC, id DESC
        LIMIT ? OFFSET ?
      `,
      [...params, limit, offset]
    );

    return res.json({
      success: true,
      records,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("Reception records error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch reception records",
    });
  }
};

const validateDate = (value) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value);

const normalizeRecord = (body) => ({
  branch: String(body.branch || "").trim(),
  customer_name: String(body.customerName || "").trim(),
  date_in: String(body.date || "").trim(),
  time_in: String(body.time || "").trim(),
  mobile_number: String(body.mobileNumber || "").trim(),
  model: String(body.model || "").trim(),
  remarks: String(body.remarks || "").trim(),
  ro_number: String(body.roNumber || "").trim(),
  ro_open_date: String(body.roOpenDate || "").trim(),
  service_advisor: String(body.serviceAdvisor || "").trim(),
  cxm: String(body.cxm || "").trim(),
  service_type: String(body.serviceType || "").trim(),
  visit_type: String(body.visitType || "").trim(),
  vehicle_num: String(body.vehicleNumber || "").trim().toUpperCase(),

  rsa_expiry_date: String(body.rsaExpiryDate || "").trim(),
  shield_expiry_date: String(body.shieldExpiryDate || "").trim(),

  chassis_number: String(body.chassisNumber || "").trim().toUpperCase(),
  delivery_date: String(body.deliveryDate || "").trim(),
});

const validateRecord = (record) => {
  if (
    !record.branch ||
    !record.date_in ||
    !record.time_in ||
    !record.vehicle_num ||
    !record.model
  ) {
    return "Branch, date, time, vehicle number and model are required";
  }

  if (!validateDate(record.date_in)) {
    return "Invalid date format";
  }

  if (!/^\d{2}:\d{2}$/.test(record.time_in)) {
    return "Invalid time format";
  }

  if (
    record.mobile_number &&
    !/^\d{10}$/.test(record.mobile_number)
  ) {
    return "Mobile number must contain exactly 10 digits";
  }

  if (
    record.visit_type &&
    !["Appointment", "Walking", "Breakdown"].includes(record.visit_type)
  ) {
    return "Invalid appointment type";
  }

  if (
    record.rsa_expiry_date &&
    !validateDate(record.rsa_expiry_date)
  ) {
    return "Invalid RSA expiry date";
  }

  if (
    record.shield_expiry_date &&
    !validateDate(record.shield_expiry_date)
  ) {
    return "Invalid Shield expiry date";
  }

  if (record.ro_open_date && !validateDate(record.ro_open_date)) {
  return "Invalid RO Open Date";
}

  if (record.delivery_date && !validateDate(record.delivery_date)) {
    return "Invalid delivery date";
  }

  return null;
};

const getModelSubSegment = async (connection, model) => {
  const [rows] = await connection.query(
    `
      SELECT sub_segment
      FROM model_master
      WHERE model_group = ?
        AND is_active = 1
      LIMIT 1
    `,
    [model]
  );

  return rows.length ? rows[0].sub_segment : null;
};


const getReceptionChassisDetails = async (req, res) => {
  try {
    const chassisNumber = String(req.params.chassisNumber || "")
      .trim()
      .toUpperCase();

    if (!chassisNumber) {
      return res.status(400).json({
        success: false,
        message: "Chassis number is required",
      });
    }

    const [rows] = await pool.query(
      `
        SELECT
          chassis_no,
          DATE_FORMAT(delivery_date, '%Y-%m-%d') AS delivery_date
        FROM sales_data_combined
        WHERE UPPER(TRIM(chassis_no)) = ?
        LIMIT 1
      `,
      [chassisNumber]
    );

    if (!rows.length) {
      return res.status(404).json({
        success: false,
        message: "Chassis number not found in Sales Data",
      });
    }

    return res.json({
      success: true,
      chassisNumber: rows[0].chassis_no,
      deliveryDate: rows[0].delivery_date || "",
    });
  } catch (error) {
    console.error("Reception chassis lookup error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch chassis details",
    });
  }
};

const createReceptionRecord = async (req, res) => {
  try {
    const record = normalizeRecord(req.body);

    if (req.user.role !== "admin") {
      const branches = getUserBranches(req.user);

      if (!branches.length) {
        return res.status(403).json({
          success: false,
          message: "No branch is assigned to this account",
        });
      }

      // Users and managers cannot create records for unassigned branches.
      if (!hasBranchAccess(req.user, record.branch)) {
        return res.status(403).json({
          success: false,
          message: "You cannot create records for this branch",
        });
      }
    }

    const validationError = validateRecord(record);

    if (validationError) {
      return res.status(400).json({
        success: false,
        message: validationError,
      });
    }

    const subSegment = await getModelSubSegment(pool, record.model);

    if (subSegment === null) {
      return res.status(400).json({
        success: false,
        message: "Invalid or inactive model selected",
      });
    }

    const [result] = await pool.query(
      `
        INSERT INTO reception_tracker (
          branch,
          customer_name,
          date_in,
          time_in,
          mobile_number,
          model,
          sub_segment,
          remarks,
          ro_number,
          ro_open_date,
          service_advisor,
          cxm,
          service_type,
          visit_type,
          vehicle_num,
          chassis_number,
delivery_date,
          rsa_expiry_date,
  shield_expiry_date
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      [
        record.branch,
        record.customer_name || null,
        record.date_in,
        record.time_in,
        record.mobile_number || null,
        record.model,
        subSegment,
        record.remarks || null,
        record.ro_number || null,
        record.ro_open_date || null,
        record.service_advisor || null,
        record.cxm || null,
        record.service_type || null,
        record.visit_type || null,
        record.vehicle_num,
        record.chassis_number || null,
        record.delivery_date || null,
        record.rsa_expiry_date || null,
        record.shield_expiry_date || null,
      ]
    );

    return res.status(201).json({
      success: true,
      message: "Reception record created successfully",
      id: result.insertId,
    });
  } catch (error) {
    console.error("Create reception record error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to create reception record",
    });
  }
};

const updateReceptionRecord = async (req, res) => {
  try {
    const id = Number.parseInt(req.params.id, 10);

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        success: false,
        message: "Invalid reception record ID",
      });
    }

    const [existingRows] = await pool.query(
      "SELECT id, branch FROM reception_tracker WHERE id = ? LIMIT 1",
      [id]
    );

    if (!existingRows.length) {
      return res.status(404).json({
        success: false,
        message: "Reception record not found",
      });
    }

    if (!hasBranchAccess(req.user, existingRows[0].branch)) {
      return res.status(403).json({
        success: false,
        message: "You cannot edit records from another branch",
      });
    }

    const record = normalizeRecord(req.body);

    if (!hasBranchAccess(req.user, record.branch)) {
      return res.status(403).json({
        success: false,
        message: "You cannot move this record to another branch",
      });
    }

    const validationError = validateRecord(record);

    if (validationError) {
      return res.status(400).json({
        success: false,
        message: validationError,
      });
    }

    const subSegment = await getModelSubSegment(pool, record.model);

    if (subSegment === null) {
      return res.status(400).json({
        success: false,
        message: "Invalid or inactive model selected",
      });
    }

    await pool.query(
      `
        UPDATE reception_tracker
        SET
          branch = ?,
          customer_name = ?,
          date_in = ?,
          time_in = ?,
          mobile_number = ?,
          model = ?,
          sub_segment = ?,
          remarks = ?,
          ro_number = ?,
          ro_open_date = ?,
          service_advisor = ?,
          cxm = ?,
          service_type = ?,
          visit_type = ?,
          vehicle_num = ?,
          chassis_number = ?,
delivery_date = ?,
          rsa_expiry_date = ?,
shield_expiry_date = ?
        WHERE id = ?
      `,
      [
        record.branch,
        record.customer_name || null,
        record.date_in,
        record.time_in,
        record.mobile_number || null,
        record.model,
        subSegment,
        record.remarks || null,
        record.ro_number || null,
        record.ro_open_date || null,
        record.service_advisor || null,
        record.cxm || null,
        record.service_type || null,
        record.visit_type || null,
        record.vehicle_num,
        record.chassis_number || null,
        record.delivery_date || null,
        record.rsa_expiry_date || null,
        record.shield_expiry_date || null,
        id,
      ]
    );

    return res.json({
      success: true,
      message: "Reception record updated successfully",
    });
  } catch (error) {
    console.error("Update reception record error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to update reception record",
    });
  }
};

const deleteReceptionRecord = async (req, res) => {
  try {
    const id = Number.parseInt(req.params.id, 10);

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        success: false,
        message: "Invalid reception record ID",
      });
    }

    const [result] = await pool.query(
      "DELETE FROM reception_tracker WHERE id = ?",
      [id]
    );

    if (!result.affectedRows) {
      return res.status(404).json({
        success: false,
        message: "Reception record not found",
      });
    }

    return res.json({
      success: true,
      message: "Reception record deleted successfully",
    });
  } catch (error) {
    console.error("Delete reception record error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to delete reception record",
    });
  }
};

module.exports = {
  getReceptionRecords,
  getReceptionOptions,
  createReceptionRecord,
  updateReceptionRecord,
  deleteReceptionRecord,
  getReceptionChassisDetails,
};
