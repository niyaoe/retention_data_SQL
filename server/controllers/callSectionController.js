
const { pool } = require("../config/db");

// Get active branches assigned to a manager
const getManagerBranchIds = async (managerId) => {
    const [rows] = await pool.query(
        `
        SELECT uba.branch_id
        FROM user_branch_access uba
        INNER JOIN branch_master b
            ON b.id = uba.branch_id
        WHERE uba.user_id = ?
          AND b.is_active = 1
        `,
        [managerId]
    );

    return rows.map(row => Number(row.branch_id));
};

// GET ACTIVE TELECALLERS FROM MANAGER'S ASSIGNED BRANCHES
const getManagerTelecallers = async (req, res) => {
    try {
        const branchIds = await getManagerBranchIds(req.user.id);

        if (!branchIds.length) {
            return res.json({
                success: true,
                users: [],
            });
        }

        const placeholders = branchIds.map(() => "?").join(",");

        const [users] = await pool.query(
            `
            SELECT
                u.id,
                u.id AS _id,
                u.full_name,
                u.full_name AS name,
                u.username,
                u.branch_id,
                b.branch_name AS branchName,
                b.branch_short AS branchShort,
                u.is_active
            FROM users u
            INNER JOIN branch_master b
                ON b.id = u.branch_id
            WHERE u.role = 'user'
              AND u.is_active = 1
              AND u.branch_id IN (${placeholders})
            ORDER BY u.full_name ASC
            `,
            branchIds
        );

        res.json({
            success: true,
            users,
        });

    } catch (error) {
        console.error("Get manager telecallers error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to load telecallers",
        });
    }
};

// Check whether a manager can view a chassis record.
// A record is visible when at least one telecaller from
// the manager's assigned branches has handled that case.
const canManagerAccessCase = async (managerId, chassisNumber) => {
    const branchIds = await getManagerBranchIds(managerId);

    if (!branchIds.length) return false;

    const placeholders = branchIds.map(() => "?").join(",");

    const [rows] = await pool.query(
        `
        SELECT 1
        FROM chassis_call_cases c
        INNER JOIN chassis_call_case_users cu
            ON cu.case_id = c.id
        INNER JOIN users handled_user
            ON handled_user.id = cu.user_id
        WHERE c.chassis_number = ?
          AND handled_user.branch_id IN (${placeholders})
        LIMIT 1
        `,
        [chassisNumber, ...branchIds]
    );

    return rows.length > 0;
};

// Automatically create Welcome Call records and mark eligible chassis as Due.
const syncWelcomeCallDueStatuses = async () => {
    // Create the shared parent case for eligible chassis.
    await pool.query(`
        INSERT IGNORE INTO chassis_call_cases (chassis_number)
        SELECT DISTINCT UPPER(TRIM(s.chassis_no))
        FROM sales_data_combined s
        WHERE s.delivery_date > '2026-12-01'
          AND s.delivery_date <= DATE_SUB(CURDATE(), INTERVAL 7 DAY)
          AND s.chassis_no IS NOT NULL
          AND TRIM(s.chassis_no) <> ''
    `);

    // Create a Welcome Call record if one does not already exist.
    await pool.query(`
        INSERT IGNORE INTO chassis_welcome_calls
            (case_id, chassis_number)
        SELECT
            c.id,
            c.chassis_number
        FROM chassis_call_cases c
        INNER JOIN sales_data_combined s
            ON UPPER(TRIM(s.chassis_no)) = c.chassis_number
        WHERE s.delivery_date > '2026-12-01'
          AND s.delivery_date <= DATE_SUB(CURDATE(), INTERVAL 7 DAY)
          AND s.chassis_no IS NOT NULL
          AND TRIM(s.chassis_no) <> ''
    `);

    // Only change an empty status. Never overwrite a manually selected status.
    await pool.query(`
        UPDATE chassis_welcome_calls w
        INNER JOIN sales_data_combined s
            ON UPPER(TRIM(s.chassis_no)) = w.chassis_number
        SET w.call_status = 'Due'
        WHERE s.delivery_date > '2026-12-01'
          AND s.delivery_date <= DATE_SUB(CURDATE(), INTERVAL 7 DAY)
          AND w.call_status IS NULL
    `);
};

// GET ALL ACTIVE CASE STATUSES
const getCaseStatuses = async (req, res) => {
    try {
        const [statuses] = await pool.query(`
      SELECT
        id,
        status_name,
        is_active
      FROM call_case_statuses
      WHERE is_active = 1
      ORDER BY status_name ASC
    `);

        res.json({
            success: true,
            statuses,
        });
    } catch (error) {
        console.error("Get case statuses error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to load case statuses",
        });
    }
};


// CREATE CASE STATUS
const createCaseStatus = async (req, res) => {
    try {
        const { statusName } = req.body;

        if (!statusName || !statusName.trim()) {
            return res.status(400).json({
                success: false,
                message: "Case status name is required",
            });
        }

        const name = statusName.trim();

        const [existing] = await pool.query(
            `SELECT id FROM call_case_statuses
       WHERE LOWER(status_name) = LOWER(?)
       LIMIT 1`,
            [name]
        );

        if (existing.length) {
            return res.status(409).json({
                success: false,
                message: "This case status already exists",
            });
        }

        const [result] = await pool.query(
            `INSERT INTO call_case_statuses
       (status_name, created_by)
       VALUES (?, ?)`,
            [name, String(req.user.id)]
        );

        res.status(201).json({
            success: true,
            message: "Case status created successfully",
            status: {
                id: result.insertId,
                statusName: name,
            },
        });
    } catch (error) {
        console.error("Create case status error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to create case status",
        });
    }
};


// UPDATE / ACTIVATE / DEACTIVATE CASE STATUS
const updateCaseStatus = async (req, res) => {
    try {
        const { id } = req.params;
        const { statusName, isActive } = req.body;

        const [rows] = await pool.query(
            `SELECT id FROM call_case_statuses WHERE id = ?`,
            [id]
        );

        if (!rows.length) {
            return res.status(404).json({
                success: false,
                message: "Case status not found",
            });
        }

        if (
            statusName === undefined &&
            isActive === undefined
        ) {
            return res.status(400).json({
                success: false,
                message: "Nothing to update",
            });
        }

        if (statusName !== undefined) {
            if (!statusName.trim()) {
                return res.status(400).json({
                    success: false,
                    message: "Status name cannot be empty",
                });
            }

            const [duplicate] = await pool.query(
                `SELECT id FROM call_case_statuses
         WHERE LOWER(status_name) = LOWER(?)
         AND id != ?
         LIMIT 1`,
                [statusName.trim(), id]
            );

            if (duplicate.length) {
                return res.status(409).json({
                    success: false,
                    message: "This status name already exists",
                });
            }
        }

        if (
            isActive !== undefined &&
            ![0, 1, true, false].includes(isActive)
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid active status",
            });
        }

        const updates = [];
        const values = [];

        if (statusName !== undefined) {
            updates.push("status_name = ?");
            values.push(statusName.trim());
        }

        if (isActive !== undefined) {
            updates.push("is_active = ?");
            values.push(isActive ? 1 : 0);
        }

        values.push(id);

        await pool.query(
            `UPDATE call_case_statuses
       SET ${updates.join(", ")}
       WHERE id = ?`,
            values
        );

        res.json({
            success: true,
            message: "Case status updated successfully",
        });
    } catch (error) {
        console.error("Update case status error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to update case status",
        });
    }
};


// GET SUBSTATUSES FOR A SELECTED STATUS
const getCaseSubstatuses = async (req, res) => {
    try {
        const { id } = req.params;

        const [statuses] = await pool.query(
            `SELECT id FROM call_case_statuses
       WHERE id = ? AND is_active = 1`,
            [id]
        );

        if (!statuses.length) {
            return res.status(404).json({
                success: false,
                message: "Case status not found or inactive",
            });
        }

        const [substatuses] = await pool.query(
            `SELECT id, status_id, substatus_name, is_active
       FROM call_case_substatuses
       WHERE status_id = ? AND is_active = 1
       ORDER BY substatus_name ASC`,
            [id]
        );

        res.json({
            success: true,
            substatuses,
        });
    } catch (error) {
        console.error("Get substatuses error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to load case substatuses",
        });
    }
};


// CREATE CASE SUBSTATUS
const createCaseSubstatus = async (req, res) => {
    try {
        const { statusId, substatusName } = req.body;

        if (!statusId || !substatusName?.trim()) {
            return res.status(400).json({
                success: false,
                message: "Status and substatus name are required",
            });
        }

        const [statuses] = await pool.query(
            `SELECT id FROM call_case_statuses
       WHERE id = ? AND is_active = 1`,
            [statusId]
        );

        if (!statuses.length) {
            return res.status(404).json({
                success: false,
                message: "Active case status not found",
            });
        }

        const name = substatusName.trim();

        const [existing] = await pool.query(
            `SELECT id FROM call_case_substatuses
       WHERE status_id = ?
       AND LOWER(substatus_name) = LOWER(?)
       LIMIT 1`,
            [statusId, name]
        );

        if (existing.length) {
            return res.status(409).json({
                success: false,
                message: "This substatus already exists for this status",
            });
        }

        const [result] = await pool.query(
            `INSERT INTO call_case_substatuses
       (status_id, substatus_name, created_by)
       VALUES (?, ?, ?)`,
            [statusId, name, String(req.user.id)]
        );

        res.status(201).json({
            success: true,
            message: "Case substatus created successfully",
            substatus: {
                id: result.insertId,
                statusId,
                substatusName: name,
            },
        });
    } catch (error) {
        console.error("Create substatus error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to create case substatus",
        });
    }
};


// UPDATE / ACTIVATE / DEACTIVATE SUBSTATUS
const updateCaseSubstatus = async (req, res) => {
    try {
        const { id } = req.params;
        const { substatusName, isActive } = req.body;

        const [rows] = await pool.query(
            `SELECT id, status_id
       FROM call_case_substatuses
       WHERE id = ?`,
            [id]
        );

        if (!rows.length) {
            return res.status(404).json({
                success: false,
                message: "Case substatus not found",
            });
        }

        if (
            substatusName === undefined &&
            isActive === undefined
        ) {
            return res.status(400).json({
                success: false,
                message: "Nothing to update",
            });
        }

        if (substatusName !== undefined) {
            if (!substatusName.trim()) {
                return res.status(400).json({
                    success: false,
                    message: "Substatus name cannot be empty",
                });
            }

            const [duplicate] = await pool.query(
                `SELECT id FROM call_case_substatuses
         WHERE status_id = ?
         AND LOWER(substatus_name) = LOWER(?)
         AND id != ?
         LIMIT 1`,
                [rows[0].status_id, substatusName.trim(), id]
            );

            if (duplicate.length) {
                return res.status(409).json({
                    success: false,
                    message: "This substatus already exists",
                });
            }
        }

        if (
            isActive !== undefined &&
            ![0, 1, true, false].includes(isActive)
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid active status",
            });
        }

        const updates = [];
        const values = [];

        if (substatusName !== undefined) {
            updates.push("substatus_name = ?");
            values.push(substatusName.trim());
        }

        if (isActive !== undefined) {
            updates.push("is_active = ?");
            values.push(isActive ? 1 : 0);
        }

        values.push(id);

        await pool.query(
            `UPDATE call_case_substatuses
       SET ${updates.join(", ")}
       WHERE id = ?`,
            values
        );

        res.json({
            success: true,
            message: "Case substatus updated successfully",
        });
    } catch (error) {
        console.error("Update substatus error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to update case substatus",
        });
    }
};


// GET CURRENT CALL CASE FOR A CHASSIS
const getCallCase = async (req, res) => {
    try {
        const { chassisNumber } = req.params;

        if (req.user.role === "manager") {
            const allowed = await canManagerAccessCase(
                req.user.id,
                String(chassisNumber).trim().toUpperCase()
            );

            if (!allowed) {
                return res.status(403).json({
                    success: false,
                    message: "You do not have access to this record",
                });
            }
        }

        const [rows] = await pool.query(
            `SELECT
        c.id,
        c.chassis_number,
        c.status_id,
        c.substatus_id,
        c.call_status,
        s.status_name,
        ss.substatus_name,
        DATE_FORMAT(c.contact_date, '%Y-%m-%d') AS contact_date,
        DATE_FORMAT(c.followup_date, '%Y-%m-%d') AS followup_date,
        DATE_FORMAT(c.booking_date, '%Y-%m-%d') AS booking_date,
        DATE_FORMAT(c.shield_end_date, '%Y-%m-%d') AS shield_end_date,
        c.assigned_to,
c.followup_completed_at,
u.full_name AS assigned_to_name,
        c.phone_number,
        c.pincode,
        c.customer_voice,
        c.updated_by,
        c.updated_by_name,
        c.created_at,
        c.updated_at
      FROM chassis_call_cases c
      LEFT JOIN call_case_statuses s ON s.id = c.status_id
      LEFT JOIN call_case_substatuses ss ON ss.id = c.substatus_id
      LEFT JOIN users u ON u.id = c.assigned_to
      WHERE c.chassis_number = ?
      LIMIT 1`,
            [chassisNumber]
        );

        res.json({
            success: true,
            callCase: rows[0] || null,
        });
    } catch (error) {
        console.error("Get call case error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to load call case",
        });
    }
};


// CREATE OR UPDATE CALL CASE
const saveCallCase = async (req, res) => {
    let connection;
    let transactionStarted = false;

    try {

        connection = await pool.getConnection();

        const { chassisNumber } = req.params;

        const {
            statusId,
            substatusId,
            callStatus,
            contactDate,
            followupDate,
            bookingDate,
            shieldEndDate,
            phoneNumber,
            pincode,
            customerVoice,
        } = req.body;

        if (!chassisNumber || !chassisNumber.trim()) {


            return res.status(400).json({
                success: false,
                message: "Chassis number is required",
            });
        }

        const cleanChassisNumber = chassisNumber.trim().toUpperCase();

        const cleanStatusId =
            statusId === "" || statusId === undefined || statusId === null
                ? null
                : Number(statusId);

        const cleanSubstatusId =
            substatusId === "" || substatusId === undefined || substatusId === null
                ? null
                : Number(substatusId);

        if (
            cleanStatusId !== null &&
            (!Number.isInteger(cleanStatusId) || cleanStatusId <= 0)
        ) {


            return res.status(400).json({
                success: false,
                message: "Invalid case status",
            });
        }

        if (
            cleanSubstatusId !== null &&
            (!Number.isInteger(cleanSubstatusId) || cleanSubstatusId <= 0)
        ) {


            return res.status(400).json({
                success: false,
                message: "Invalid case substatus",
            });
        }

        if (cleanSubstatusId !== null && cleanStatusId === null) {


            return res.status(400).json({
                success: false,
                message: "Select a case status before selecting a substatus",
            });
        }
        const cleanCallStatus = String(callStatus || "").trim();

        const allowedCallStatuses = [
            "Closed",
            "Complaint",
            "Follow-up",
        ];

        if (!cleanCallStatus) {
            return res.status(400).json({
                success: false,
                message: "Call status is required",
            });
        }

        if (!allowedCallStatuses.includes(cleanCallStatus)) {
            return res.status(400).json({
                success: false,
                message: "Invalid call status",
            });
        }

        const cleanContactDate = contactDate || null;
        const cleanFollowupDate = followupDate || null;
        const cleanBookingDate = bookingDate || null;
        const cleanShieldEndDate = shieldEndDate || null;
        const cleanCustomerVoice =
            customerVoice === undefined || customerVoice === null
                ? null
                : String(customerVoice).trim() || null;

        const cleanPhoneNumber =
            phoneNumber === undefined || phoneNumber === null
                ? null
                : String(phoneNumber).replace(/\D/g, "").trim() || null;

        const cleanPincode =
            pincode === undefined || pincode === null
                ? null
                : String(pincode).replace(/\D/g, "").trim() || null;

        if (cleanPhoneNumber && !/^\d{10}$/.test(cleanPhoneNumber)) {
            return res.status(400).json({
                success: false,
                message: "Phone number must contain exactly 10 digits",
            });
        }

        if (cleanPincode && !/^\d{6}$/.test(cleanPincode)) {
            return res.status(400).json({
                success: false,
                message: "Pincode must contain exactly 6 digits",
            });
        }


        const validDate = (value) => {
            if (value === null) return true;

            if (
                typeof value !== "string" ||
                !/^\d{4}-\d{2}-\d{2}$/.test(value)
            ) {
                return false;
            }

            const [year, month, day] = value.split("-").map(Number);
            const date = new Date(Date.UTC(year, month - 1, day));

            return (
                date.getUTCFullYear() === year &&
                date.getUTCMonth() === month - 1 &&
                date.getUTCDate() === day
            );
        };

        if (
            !validDate(cleanContactDate) ||
            !validDate(cleanFollowupDate) ||
            !validDate(cleanBookingDate) ||
            !validDate(cleanShieldEndDate)
        ) {


            return res.status(400).json({
                success: false,
                message: "Invalid contact date or follow-up date",
            });
        }

        // Validate selected status
        if (cleanStatusId !== null) {
            const [statuses] = await connection.query(
                `SELECT id, status_name
         FROM call_case_statuses
         WHERE id = ? AND is_active = 1
         LIMIT 1`,
                [cleanStatusId]
            );

            if (!statuses.length) {


                return res.status(400).json({
                    success: false,
                    message: "Selected case status is not active or does not exist",
                });
            }
        }

        // Validate substatus belongs to selected status
        if (cleanSubstatusId !== null) {
            const [substatuses] = await connection.query(
                `SELECT id, substatus_name
         FROM call_case_substatuses
         WHERE id = ?
           AND status_id = ?
           AND is_active = 1
         LIMIT 1`,
                [cleanSubstatusId, cleanStatusId]
            );

            if (!substatuses.length) {


                return res.status(400).json({
                    success: false,
                    message: "Selected substatus is invalid for this status",
                });
            }
        }

        const [bookingStatusRows] = cleanStatusId === null
            ? [[]]
            : await connection.query(
                `SELECT status_name
         FROM call_case_statuses
         WHERE id = ?
         LIMIT 1`,
                [cleanStatusId]
            );

        const bookingStatusName =
            bookingStatusRows[0]?.status_name?.trim().toLowerCase();

        const bookingSubstatusName =
            cleanSubstatusId === null
                ? ""
                : (
                    await connection.query(
                        `SELECT substatus_name
                 FROM call_case_substatuses
                 WHERE id = ?
                 LIMIT 1`,
                        [cleanSubstatusId]
                    )
                )[0][0]?.substatus_name?.trim().toLowerCase();

        const requiresBookingDate =
            ["customer interested", "customer intrested"].includes(
                bookingStatusName
            ) &&
            ["booking received", "booking recieved"].includes(
                bookingSubstatusName
            );

        if (requiresBookingDate && !cleanBookingDate) {
            return res.status(400).json({
                success: false,
                message: "Booking date is required for Booking Received",
            });
        }

        await connection.beginTransaction();
        transactionStarted = true;

        // Create an empty row if this chassis does not have a case yet.
        // The unique chassis_number constraint prevents duplicate cases.
        await connection.query(
            `INSERT IGNORE INTO chassis_call_cases (chassis_number)
       VALUES (?)`,
            [cleanChassisNumber]
        );

        // Lock the case row while saving, preventing simultaneous updates
        const [existingRows] = await connection.query(
            `SELECT
        c.*,
        s.status_name,
        ss.substatus_name,
        DATE_FORMAT(c.contact_date, '%Y-%m-%d') AS old_contact_date,
        DATE_FORMAT(c.booking_date, '%Y-%m-%d') AS old_booking_date,
        DATE_FORMAT(c.followup_date, '%Y-%m-%d') AS old_followup_date,
        DATE_FORMAT(c.shield_end_date, '%Y-%m-%d') AS old_shield_end_date
      FROM chassis_call_cases c
      LEFT JOIN call_case_statuses s ON s.id = c.status_id
      LEFT JOIN call_case_substatuses ss ON ss.id = c.substatus_id
      WHERE c.chassis_number = ?
      LIMIT 1
      FOR UPDATE`,
            [cleanChassisNumber]
        );

        const oldCase = existingRows[0];

        const [newStatusRows] =
            cleanStatusId === null
                ? [[{ status_name: null }]]
                : await connection.query(
                    `SELECT status_name
             FROM call_case_statuses
             WHERE id = ?`,
                    [cleanStatusId]
                );

        const [newSubstatusRows] =
            cleanSubstatusId === null
                ? [[{ substatus_name: null }]]
                : await connection.query(
                    `SELECT substatus_name
             FROM call_case_substatuses
             WHERE id = ?`,
                    [cleanSubstatusId]
                );

        const newStatusName = newStatusRows[0]?.status_name || null;
        const newSubstatusName =
            newSubstatusRows[0]?.substatus_name || null;

        const oldValues = {
            status: oldCase.status_name || null,
            substatus: oldCase.substatus_name || null,
            callStatus: oldCase.call_status || null,
            contactDate: oldCase.old_contact_date || null,
            followupDate: oldCase.old_followup_date || null,
            bookingDate: oldCase.old_booking_date || null,
            shieldEndDate: oldCase.old_shield_end_date || null,
            customerVoice: oldCase.customer_voice || null,
            phoneNumber: oldCase.phone_number || null,
            pincode: oldCase.pincode || null,
        };

        const newValues = {
            status: newStatusName,
            substatus: newSubstatusName,
            callStatus: cleanCallStatus,
            contactDate: cleanContactDate,
            followupDate: cleanFollowupDate,
            bookingDate: cleanBookingDate,
            shieldEndDate: cleanShieldEndDate,
            customerVoice: cleanCustomerVoice,
            phoneNumber: cleanPhoneNumber,
            pincode: cleanPincode,
        };

        const changedFields = [];

        if (oldCase.status_id !== cleanStatusId) {
            changedFields.push("status");
        }

        if (oldCase.substatus_id !== cleanSubstatusId) {
            changedFields.push("substatus");
        }
        if (oldValues.callStatus !== newValues.callStatus) {
            changedFields.push("callStatus");
        }

        if (oldValues.contactDate !== newValues.contactDate) {
            changedFields.push("contactDate");
        }

        if (oldValues.followupDate !== newValues.followupDate) {
            changedFields.push("followupDate");
        }

        if (oldValues.bookingDate !== newValues.bookingDate) {
            changedFields.push("bookingDate");
        }

        if (oldValues.shieldEndDate !== newValues.shieldEndDate) {
            changedFields.push("shieldEndDate");
        }

        if (oldValues.customerVoice !== newValues.customerVoice) {
            changedFields.push("customerVoice");
        }

        if (oldValues.phoneNumber !== newValues.phoneNumber) {
            changedFields.push("phoneNumber");
        }

        if (oldValues.pincode !== newValues.pincode) {
            changedFields.push("pincode");
        }


        // Ownership restrictions removed.
        // Any authenticated user can update any call record.
        // Do not automatically assign records to the current user.

        // Preserve existing assignment value without enforcing ownership.

        const followupChanged =
            oldValues.followupDate !== newValues.followupDate;

        const followupCompletedAt = followupChanged
            ? null
            : oldCase.followup_completed_at;



        const updatedBy = String(req.user.id);
        const updatedByName =
            req.user.name || req.user.fullName || "Unknown";

        await connection.query(
            `UPDATE chassis_call_cases
   SET
     status_id = ?,
     substatus_id = ?,
     call_status = ?,
     contact_date = ?,
           followup_date = ?,
           booking_date = ?,
           shield_end_date = ?,
      followup_completed_at = ?,
     phone_number = ?,
     pincode = ?,
     customer_voice = ?,
     updated_by = ?,
     updated_by_name = ?,
     updated_at = CURRENT_TIMESTAMP
   WHERE id = ?`,
            [
                cleanStatusId,
                cleanSubstatusId,
                cleanCallStatus,
                cleanContactDate,
                cleanFollowupDate,
                cleanBookingDate,
                cleanShieldEndDate,

                followupCompletedAt,
                cleanPhoneNumber,
                cleanPincode,
                cleanCustomerVoice,
                updatedBy,
                updatedByName,
                oldCase.id,
            ]
        );

        // Track every user who saves this case.
        // Never remove previous users from this table.
        await connection.query(
            `INSERT INTO chassis_call_case_users
        (case_id, user_id)
     VALUES (?, ?)
     ON DUPLICATE KEY UPDATE
        last_updated_at = CURRENT_TIMESTAMP`,
            [oldCase.id, Number(req.user.id)]
        );

        // Add history only when something actually changed
        if (changedFields.length > 0) {
            await connection.query(
                `INSERT INTO chassis_call_history (
          case_id,
          chassis_number,
          old_status,
          new_status,
          old_call_status,
          new_call_status,
          old_substatus,
          new_substatus,
          old_contact_date,
          new_contact_date,
          old_followup_date,
          new_followup_date,
          old_booking_date,
          new_booking_date,
          old_shield_end_date,
new_shield_end_date,
          old_phone_number,
          new_phone_number,
          old_pincode,
          new_pincode,
          old_customer_voice,
          new_customer_voice,
          changed_fields,
          updated_by,
          updated_by_name
                ) VALUES (
    ?, ?, ?, ?, ?, ?, ?, ?,
    ?, ?, ?, ?, ?, ?, ?, ?,
    ?, ?, ?, ?, ?, ?, ?, ?,
    ?
)`,
                [
                    oldCase.id,
                    cleanChassisNumber,
                    oldValues.status,
                    newValues.status,
                    oldValues.callStatus,
                    newValues.callStatus,
                    oldValues.substatus,
                    newValues.substatus,
                    oldValues.contactDate,
                    newValues.contactDate,
                    oldValues.followupDate,
                    newValues.followupDate,
                    oldValues.bookingDate,
                    newValues.bookingDate,
                    oldValues.shieldEndDate,
                    newValues.shieldEndDate,
                    oldValues.phoneNumber,
                    newValues.phoneNumber,
                    oldValues.pincode,
                    newValues.pincode,
                    oldValues.customerVoice,
                    newValues.customerVoice,
                    JSON.stringify(changedFields),
                    updatedBy,
                    updatedByName,
                ]
            );
        }

        await connection.commit();
        transactionStarted = false;

        res.json({
            success: true,
            message: "Call case saved successfully",
            changedFields,
        });
    } catch (error) {
        if (connection && transactionStarted) {
            await connection.rollback();
        }

        console.error("Save call case error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to save call case",
        });
    } finally {
        if (connection) {
            connection.release();
        }

    }
};



// GET CALL CASE HISTORY
const getCallCaseHistory = async (req, res) => {
    try {
        const { chassisNumber } = req.params;

        if (req.user.role === "manager") {
            const allowed = await canManagerAccessCase(
                req.user.id,
                String(chassisNumber).trim().toUpperCase()
            );

            if (!allowed) {
                return res.status(403).json({
                    success: false,
                    message: "You do not have access to this record",
                });
            }
        }

        const page = Math.max(1, parseInt(req.query.page, 10) || 1);
        const limit = Math.min(
            100,
            Math.max(1, parseInt(req.query.limit, 10) || 20)
        );
        const offset = (page - 1) * limit;

        const [history] = await pool.query(
            `
            SELECT
                id,
                chassis_number,
                call_type,

                old_status,
                new_status,
                old_substatus,
                new_substatus,
                old_call_status,
                new_call_status,

                DATE_FORMAT(old_contact_date, '%Y-%m-%d') AS old_contact_date,
                DATE_FORMAT(new_contact_date, '%Y-%m-%d') AS new_contact_date,

                DATE_FORMAT(old_followup_date, '%Y-%m-%d') AS old_followup_date,
                DATE_FORMAT(new_followup_date, '%Y-%m-%d') AS new_followup_date,

                DATE_FORMAT(old_booking_date, '%Y-%m-%d') AS old_booking_date,
                DATE_FORMAT(new_booking_date, '%Y-%m-%d') AS new_booking_date,

                DATE_FORMAT(old_shield_end_date, '%Y-%m-%d') AS old_shield_end_date,
DATE_FORMAT(new_shield_end_date, '%Y-%m-%d') AS new_shield_end_date,

DATE_FORMAT(old_rsa_end_date, '%Y-%m-%d') AS old_rsa_end_date,
DATE_FORMAT(new_rsa_end_date, '%Y-%m-%d') AS new_rsa_end_date,

                old_phone_number,
                new_phone_number,
                old_pincode,
                new_pincode,

                old_present_district,
                new_present_district,


                old_customer_voice,
                new_customer_voice,

                old_d1_remarks,
                new_d1_remarks,
                old_sa_remarks,
                new_sa_remarks,

                changed_fields,
                updated_by,
                updated_by_name,
                updated_at

            FROM chassis_call_history
            WHERE chassis_number = ?
            ORDER BY updated_at DESC, id DESC
            LIMIT ? OFFSET ?
            `,
            [chassisNumber, limit, offset]
        );

        const [countRows] = await pool.query(
            `
            SELECT COUNT(*) AS total
            FROM chassis_call_history
            WHERE chassis_number = ?
            `,
            [chassisNumber]
        );

        res.json({
            success: true,
            history,
            pagination: {
                page,
                limit,
                total: countRows[0].total,
                totalPages: Math.ceil(countRows[0].total / limit),
            },
        });

    } catch (error) {
        console.error("Get call case history error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to load call case history",
        });
    }
};



const getAdminCaseStatuses = async (req, res) => {
    try {
        const [statuses] = await pool.query(`
      SELECT id, status_name, is_active, created_at
      FROM call_case_statuses
      ORDER BY status_name ASC
    `);

        const [substatuses] = await pool.query(`
      SELECT id, status_id, substatus_name, is_active, created_at
      FROM call_case_substatuses
      ORDER BY substatus_name ASC
    `);

        res.json({
            success: true,
            statuses,
            substatuses,
        });
    } catch (error) {
        console.error("Get admin case statuses error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to load case status management",
        });
    }
};


// GET FOLLOW-UP DASHBOARD SUMMARY
const getFollowupSummary = async (req, res) => {
    try {
        const isAdmin = req.user.role === "admin";
        const where = [];
        const params = [];

        // All users can see all call records.
        // Admin can optionally filter by assigned user.
        // Admin can optionally filter by assigned user.
        // Admin can filter by the user who last updated the record.
        // Admin can filter by any user who has handled the case.
        if (isAdmin && req.query.updatedBy) {
            const updatedBy = Number(req.query.updatedBy);

            if (!Number.isInteger(updatedBy) || updatedBy <= 0) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid user ID",
                });
            }

            where.push(`
        EXISTS (
            SELECT 1
            FROM chassis_call_case_users cu
            WHERE cu.case_id = chassis_call_cases.id
              AND cu.user_id = ?
        )
    `);

            params.push(updatedBy);
        }

        // Regular users see every case they have handled.
        const isManager = req.user.role === "manager";

        if (isManager) {
            const branchIds = await getManagerBranchIds(req.user.id);

            if (!branchIds.length) {
                return res.json({
                    success: true,
                    summary: {
                        total: 0,
                        open: 0,
                        closed: 0,
                        complaints: 0,
                        followups: 0,
                    },
                });
            }

            const selectedUserId = req.query.updatedBy
                ? Number(req.query.updatedBy)
                : null;

            if (
                selectedUserId !== null &&
                (!Number.isInteger(selectedUserId) || selectedUserId <= 0)
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid telecaller ID",
                });
            }

            const placeholders = branchIds.map(() => "?").join(",");

            // Validate selected telecaller belongs to manager's branches.
            if (selectedUserId !== null) {
                const [validUsers] = await pool.query(
                    `
            SELECT id
            FROM users
            WHERE id = ?
              AND role = 'user'
              AND is_active = 1
              AND branch_id IN (${placeholders})
            LIMIT 1
            `,
                    [selectedUserId, ...branchIds]
                );

                if (!validUsers.length) {
                    return res.status(403).json({
                        success: false,
                        message: "You cannot access this telecaller",
                    });
                }
            }

            const selectedFilter = selectedUserId !== null
                ? "AND cu.user_id = ?"
                : "";

            where.push(`
        EXISTS (
            SELECT 1
            FROM chassis_call_case_users cu
            INNER JOIN users handled_user
                ON handled_user.id = cu.user_id
            WHERE cu.case_id = chassis_call_cases.id
              AND handled_user.role = 'user'
              AND handled_user.branch_id IN (${placeholders})
              ${selectedFilter}
        )
    `);

            params.push(...branchIds);

            if (selectedUserId !== null) {
                params.push(selectedUserId);
            }

        } else if (!isAdmin) {
            where.push(`
        EXISTS (
            SELECT 1
            FROM chassis_call_case_users cu
            WHERE cu.case_id = chassis_call_cases.id
              AND cu.user_id = ?
        )
    `);

            params.push(Number(req.user.id));
        }

        // Regular users see only records they last updated.
        // if (!isAdmin) {
        //     where.push("updated_by = ?");
        //     params.push(String(req.user.id));
        // }

        const whereSQL = where.length
            ? `WHERE ${where.join(" AND ")}`
            : "";

        const [rows] = await pool.query(
            `SELECT
                COUNT(*) AS total,
                COALESCE(SUM(call_status IN ('Complaint', 'Follow-up')), 0) AS open,
                COALESCE(SUM(call_status = 'Closed'), 0) AS closed,
                COALESCE(SUM(call_status = 'Complaint'), 0) AS complaints,
                COALESCE(SUM(call_status = 'Follow-up'), 0) AS followups
             FROM chassis_call_cases
             ${whereSQL}`,
            params
        );

        const summary = rows[0];

        res.json({
            success: true,
            summary: {
                total: Number(summary.total),
                open: Number(summary.open),
                closed: Number(summary.closed),
                complaints: Number(summary.complaints),
                followups: Number(summary.followups),
            },
        });
    } catch (error) {
        console.error("Follow-up summary error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to load follow-up summary",
        });
    }
};

const isValidDateOnly = (value) => {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return false;
    }

    const [year, month, day] = value.split("-").map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));

    return (
        date.getUTCFullYear() === year &&
        date.getUTCMonth() === month - 1 &&
        date.getUTCDate() === day
    );
};


// GET FOLLOW-UP DASHBOARD LIST
const getFollowups = async (req, res) => {
    try {
        const page = Math.max(1, parseInt(req.query.page, 10) || 1);
        const limit = Math.min(
            100,
            Math.max(1, parseInt(req.query.limit, 10) || 25)
        );
        const offset = (page - 1) * limit;

        const isAdmin = req.user.role === "admin";
        const isManager = req.user.role === "manager";

        const view = req.query.view || "open";
        const status = req.query.status;

        if (!["open", "closed", "all"].includes(view)) {
            return res.status(400).json({
                success: false,
                message: "Invalid dashboard view",
            });
        }

        if (
            status &&
            !["Complaint", "Follow-up", "Closed"].includes(status)
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid call status",
            });
        }

        if (
            (view === "open" && status === "Closed") ||
            (view === "closed" && status && status !== "Closed")
        ) {
            return res.status(400).json({
                success: false,
                message: "Call status does not match dashboard view",
            });
        }

        const caseStatusId = req.query.caseStatusId
            ? Number(req.query.caseStatusId)
            : null;

        const caseSubstatusId = req.query.caseSubstatusId
            ? Number(req.query.caseSubstatusId)
            : null;

        if (
            caseStatusId !== null &&
            (!Number.isInteger(caseStatusId) || caseStatusId <= 0)
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid case status ID",
            });
        }

        if (
            caseSubstatusId !== null &&
            (!Number.isInteger(caseSubstatusId) || caseSubstatusId <= 0)
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid case substatus ID",
            });
        }

        if (caseSubstatusId !== null && caseStatusId === null) {
            return res.status(400).json({
                success: false,
                message: "Select a case status first",
            });
        }

        const followupDate = req.query.followupDate || null;

        const contactDate = req.query.contactDate || null;

        const bookingDate = req.query.bookingDate || null;

        if (bookingDate && !isValidDateOnly(bookingDate)) {
            return res.status(400).json({
                success: false,
                message: "Invalid booking date",
            });
        }

        if (contactDate && !isValidDateOnly(contactDate)) {
            return res.status(400).json({
                success: false,
                message: "Invalid contact date",
            });
        }

        if (followupDate) {
            const isValidFollowupDate =
                /^\d{4}-\d{2}-\d{2}$/.test(followupDate);

            if (!isValidFollowupDate) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid follow-up date",
                });
            }

            const [year, month, day] = followupDate.split("-").map(Number);
            const parsedDate = new Date(
                Date.UTC(year, month - 1, day)
            );

            if (
                parsedDate.getUTCFullYear() !== year ||
                parsedDate.getUTCMonth() !== month - 1 ||
                parsedDate.getUTCDate() !== day
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid follow-up date",
                });
            }
        }

        const where = [];
        const params = [];

        // ADMIN: optionally filter by selected user.
        if (isAdmin && req.query.updatedBy) {
            const updatedBy = Number(req.query.updatedBy);

            if (!Number.isInteger(updatedBy) || updatedBy <= 0) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid user ID",
                });
            }

            where.push(`
                EXISTS (
                    SELECT 1
                    FROM chassis_call_case_users cu
                    WHERE cu.case_id = c.id
                      AND cu.user_id = ?
                )
            `);

            params.push(updatedBy);
        }

        // MANAGER: only records handled by active telecallers
        // belonging to the manager's assigned branches.
        if (isManager) {
            const branchIds = await getManagerBranchIds(req.user.id);

            if (!branchIds.length) {
                return res.json({
                    success: true,
                    followups: [],
                    pagination: {
                        page,
                        limit,
                        total: 0,
                        totalPages: 0,
                    },
                });
            }

            const selectedUserId = req.query.updatedBy
                ? Number(req.query.updatedBy)
                : null;

            if (
                selectedUserId !== null &&
                (!Number.isInteger(selectedUserId) || selectedUserId <= 0)
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid telecaller ID",
                });
            }

            const placeholders = branchIds.map(() => "?").join(",");

            // Validate selected telecaller belongs to manager's branches.
            if (selectedUserId !== null) {
                const [validUsers] = await pool.query(
                    `
                    SELECT id
                    FROM users
                    WHERE id = ?
                      AND role = 'user'
                      AND is_active = 1
                      AND branch_id IN (${placeholders})
                    LIMIT 1
                    `,
                    [selectedUserId, ...branchIds]
                );

                if (!validUsers.length) {
                    return res.status(403).json({
                        success: false,
                        message: "You cannot access this telecaller",
                    });
                }
            }

            const selectedFilter =
                selectedUserId !== null
                    ? "AND cu.user_id = ?"
                    : "";

            where.push(`
                EXISTS (
                    SELECT 1
                    FROM chassis_call_case_users cu
                    INNER JOIN users handled_user
                        ON handled_user.id = cu.user_id
                    WHERE cu.case_id = c.id
                      AND handled_user.role = 'user'
                      AND handled_user.is_active = 1
                      AND handled_user.branch_id IN (${placeholders})
                      ${selectedFilter}
                )
            `);

            params.push(...branchIds);

            if (selectedUserId !== null) {
                params.push(selectedUserId);
            }

        } else if (!isAdmin) {
            // NORMAL USER: only records they have handled.
            where.push(`
                EXISTS (
                    SELECT 1
                    FROM chassis_call_case_users cu
                    WHERE cu.case_id = c.id
                      AND cu.user_id = ?
                )
            `);

            params.push(Number(req.user.id));
        }

        // Dashboard view filter.
        if (view === "open") {
            where.push(
                "c.call_status IN ('Complaint', 'Follow-up')"
            );
        } else if (view === "closed") {
            where.push("c.call_status = 'Closed'");
        }

        if (status) {
            where.push("c.call_status = ?");
            params.push(status);
        }

        if (caseStatusId !== null) {
            where.push("c.status_id = ?");
            params.push(caseStatusId);
        }

        if (caseSubstatusId !== null) {
            where.push("c.substatus_id = ?");
            params.push(caseSubstatusId);
        }

        if (followupDate) {
            where.push("c.followup_date = ?");
            params.push(followupDate);
        }

        if (contactDate) {
            where.push("c.contact_date = ?");
            params.push(contactDate);
        }

        if (bookingDate) {
            where.push("c.booking_date = ?");
            params.push(bookingDate);
        }

        const whereSQL = where.length
            ? `WHERE ${where.join(" AND ")}`
            : "";

        const [followups] = await pool.query(
            `
            SELECT
                c.id,
                c.chassis_number,
                c.status_id,
                c.substatus_id,
                s.status_name,
                ss.substatus_name,
                c.call_status,

                DATE_FORMAT(
                    c.contact_date, '%Y-%m-%d'
                ) AS contact_date,

                DATE_FORMAT(
                    c.followup_date, '%Y-%m-%d'
                ) AS followup_date,

                DATE_FORMAT(
                    c.booking_date, '%Y-%m-%d'
                ) AS booking_date,

                c.phone_number,
                c.customer_voice,
                c.updated_by,
                c.updated_by_name,

                ub.branch_name AS updated_by_branch_name,
                ub.branch_short AS updated_by_branch_short,

                c.updated_at

            FROM chassis_call_cases c

            LEFT JOIN call_case_statuses s
                ON s.id = c.status_id

            LEFT JOIN call_case_substatuses ss
                ON ss.id = c.substatus_id

            LEFT JOIN users updated_user
                ON updated_user.id = c.updated_by

            LEFT JOIN branch_master ub
                ON ub.id = updated_user.branch_id

            ${whereSQL}

            ORDER BY
                c.followup_date IS NULL ASC,
                c.followup_date ASC,
                c.id ASC

            LIMIT ? OFFSET ?
            `,
            [...params, limit, offset]
        );

        const [countRows] = await pool.query(
            `
            SELECT COUNT(*) AS total
            FROM chassis_call_cases c
            ${whereSQL}
            `,
            params
        );

        const total = Number(countRows[0].total);

        return res.json({
            success: true,
            followups,
            pagination: {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit),
            },
        });

    } catch (error) {
        console.error("Get follow-ups error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to load follow-ups",
        });
    }
};




// ======================================================
// WELCOME CALL APIs
// ======================================================

// GET ACTIVE WELCOME STATUSES
const getWelcomeStatuses = async (req, res) => {
    try {
        const [statuses] = await pool.query(`
            SELECT id, status_name, is_active
            FROM welcome_call_statuses
            WHERE is_active = 1
            ORDER BY status_name
        `);

        res.json({ success: true, statuses });
    } catch (error) {
        console.error("Get welcome statuses error:", error);
        res.status(500).json({
            success: false,
            message: "Unable to load welcome statuses",
        });
    }
};

// GET WELCOME SUBSTATUSES
const getWelcomeSubstatuses = async (req, res) => {
    try {
        const { id } = req.params;

        const [substatuses] = await pool.query(`
            SELECT id, status_id, substatus_name, is_active
            FROM welcome_call_substatuses
            WHERE status_id = ? AND is_active = 1
            ORDER BY substatus_name
        `, [id]);

        res.json({ success: true, substatuses });
    } catch (error) {
        console.error("Get welcome substatuses error:", error);
        res.status(500).json({
            success: false,
            message: "Unable to load welcome substatuses",
        });
    }
};

// ADMIN: GET ALL WELCOME STATUSES AND SUBSTATUSES
const getAdminWelcomeStatuses = async (req, res) => {
    try {
        const [[statuses], [substatuses]] = await Promise.all([
            pool.query(`
                SELECT id, status_name, is_active, created_at
                FROM welcome_call_statuses
                ORDER BY status_name
            `),
            pool.query(`
                SELECT id, status_id, substatus_name, is_active, created_at
                FROM welcome_call_substatuses
                ORDER BY substatus_name
            `),
        ]);

        res.json({ success: true, statuses, substatuses });
    } catch (error) {
        console.error("Get admin welcome statuses error:", error);
        res.status(500).json({
            success: false,
            message: "Unable to load welcome status management",
        });
    }
};

// CREATE WELCOME STATUS
const createWelcomeStatus = async (req, res) => {
    try {
        const name = String(req.body.statusName || "").trim();

        if (!name) {
            return res.status(400).json({
                success: false,
                message: "Welcome status name is required",
            });
        }

        const [existing] = await pool.query(`
            SELECT id FROM welcome_call_statuses
            WHERE LOWER(status_name) = LOWER(?)
            LIMIT 1
        `, [name]);

        if (existing.length) {
            return res.status(409).json({
                success: false,
                message: "This welcome status already exists",
            });
        }

        const [result] = await pool.query(`
            INSERT INTO welcome_call_statuses (status_name, created_by)
            VALUES (?, ?)
        `, [name, String(req.user.id)]);

        res.status(201).json({
            success: true,
            message: "Welcome status created",
            status: { id: result.insertId, status_name: name },
        });
    } catch (error) {
        console.error("Create welcome status error:", error);
        res.status(500).json({
            success: false,
            message: "Unable to create welcome status",
        });
    }
};

// UPDATE / ACTIVATE / DEACTIVATE WELCOME STATUS
const updateWelcomeStatus = async (req, res) => {
    try {
        const { id } = req.params;
        const { statusName, isActive } = req.body;

        if (statusName === undefined && isActive === undefined) {
            return res.status(400).json({
                success: false,
                message: "Nothing to update",
            });
        }

        const [rows] = await pool.query(
            "SELECT id FROM welcome_call_statuses WHERE id = ?",
            [id]
        );

        if (!rows.length) {
            return res.status(404).json({
                success: false,
                message: "Welcome status not found",
            });
        }

        const updates = [];
        const values = [];

        if (statusName !== undefined) {
            const name = String(statusName).trim();

            if (!name) {
                return res.status(400).json({
                    success: false,
                    message: "Status name cannot be empty",
                });
            }

            const [duplicate] = await pool.query(`
                SELECT id FROM welcome_call_statuses
                WHERE LOWER(status_name) = LOWER(?) AND id <> ?
                LIMIT 1
            `, [name, id]);

            if (duplicate.length) {
                return res.status(409).json({
                    success: false,
                    message: "This welcome status already exists",
                });
            }

            updates.push("status_name = ?");
            values.push(name);
        }

        if (isActive !== undefined) {
            if (![0, 1, true, false].includes(isActive)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid active status",
                });
            }

            updates.push("is_active = ?");
            values.push(isActive ? 1 : 0);
        }

        values.push(id);

        await pool.query(
            `UPDATE welcome_call_statuses
             SET ${updates.join(", ")}
             WHERE id = ?`,
            values
        );

        res.json({
            success: true,
            message: "Welcome status updated",
        });
    } catch (error) {
        console.error("Update welcome status error:", error);
        res.status(500).json({
            success: false,
            message: "Unable to update welcome status",
        });
    }
};

// CREATE WELCOME SUBSTATUS
const createWelcomeSubstatus = async (req, res) => {
    try {
        const { statusId, substatusName } = req.body;
        const name = String(substatusName || "").trim();

        if (!statusId || !name) {
            return res.status(400).json({
                success: false,
                message: "Status and substatus name are required",
            });
        }

        const [statuses] = await pool.query(`
            SELECT id FROM welcome_call_statuses
            WHERE id = ? AND is_active = 1
        `, [statusId]);

        if (!statuses.length) {
            return res.status(400).json({
                success: false,
                message: "Active welcome status not found",
            });
        }

        const [existing] = await pool.query(`
            SELECT id FROM welcome_call_substatuses
            WHERE status_id = ?
              AND LOWER(substatus_name) = LOWER(?)
            LIMIT 1
        `, [statusId, name]);

        if (existing.length) {
            return res.status(409).json({
                success: false,
                message: "This welcome substatus already exists",
            });
        }

        const [result] = await pool.query(`
            INSERT INTO welcome_call_substatuses
                (status_id, substatus_name, created_by)
            VALUES (?, ?, ?)
        `, [statusId, name, String(req.user.id)]);

        res.status(201).json({
            success: true,
            message: "Welcome substatus created",
            substatus: {
                id: result.insertId,
                status_id: statusId,
                substatus_name: name,
            },
        });
    } catch (error) {
        console.error("Create welcome substatus error:", error);
        res.status(500).json({
            success: false,
            message: "Unable to create welcome substatus",
        });
    }
};

// UPDATE / ACTIVATE / DEACTIVATE WELCOME SUBSTATUS
const updateWelcomeSubstatus = async (req, res) => {
    try {
        const { id } = req.params;
        const { substatusName, isActive } = req.body;

        const [rows] = await pool.query(`
            SELECT id, status_id
            FROM welcome_call_substatuses
            WHERE id = ?
        `, [id]);

        if (!rows.length) {
            return res.status(404).json({
                success: false,
                message: "Welcome substatus not found",
            });
        }

        if (substatusName === undefined && isActive === undefined) {
            return res.status(400).json({
                success: false,
                message: "Nothing to update",
            });
        }

        const updates = [];
        const values = [];

        if (substatusName !== undefined) {
            const name = String(substatusName).trim();

            if (!name) {
                return res.status(400).json({
                    success: false,
                    message: "Substatus name cannot be empty",
                });
            }

            const [duplicate] = await pool.query(`
                SELECT id FROM welcome_call_substatuses
                WHERE status_id = ?
                  AND LOWER(substatus_name) = LOWER(?)
                  AND id <> ?
                LIMIT 1
            `, [rows[0].status_id, name, id]);

            if (duplicate.length) {
                return res.status(409).json({
                    success: false,
                    message: "This welcome substatus already exists",
                });
            }

            updates.push("substatus_name = ?");
            values.push(name);
        }

        if (isActive !== undefined) {
            if (![0, 1, true, false].includes(isActive)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid active status",
                });
            }

            updates.push("is_active = ?");
            values.push(isActive ? 1 : 0);
        }

        values.push(id);

        await pool.query(
            `UPDATE welcome_call_substatuses
             SET ${updates.join(", ")}
             WHERE id = ?`,
            values
        );

        res.json({
            success: true,
            message: "Welcome substatus updated",
        });
    } catch (error) {
        console.error("Update welcome substatus error:", error);
        res.status(500).json({
            success: false,
            message: "Unable to update welcome substatus",
        });
    }
};

// GET CURRENT WELCOME CALL
const getWelcomeCall = async (req, res) => {
    try {
        await syncWelcomeCallDueStatuses();

        const chassisNumber = String(req.params.chassisNumber || "")
            .trim()
            .toUpperCase();

        if (req.user.role === "manager") {
            const allowed = await canManagerAccessCase(
                req.user.id,
                chassisNumber
            );

            if (!allowed) {
                return res.status(403).json({
                    success: false,
                    message: "You do not have access to this record",
                });
            }
        }

        const [rows] = await pool.query(`
            SELECT
                w.id,
                w.chassis_number,
                w.status_id,
                w.substatus_id,
                s.status_name,
                ss.substatus_name,
                w.call_status,
                DATE_FORMAT(w.contact_date, '%Y-%m-%d') AS contact_date,
                DATE_FORMAT(w.followup_date, '%Y-%m-%d') AS followup_date,
                DATE_FORMAT(w.shield_end_date, '%Y-%m-%d') AS shield_end_date,
DATE_FORMAT(w.rsa_end_date, '%Y-%m-%d') AS rsa_end_date,
                w.phone_number,
                w.pincode,
                w.present_district,
                w.customer_voice,
                w.d1_remarks,
                w.updated_by,
                w.updated_by_name,
                w.updated_at
            FROM chassis_welcome_calls w
            LEFT JOIN welcome_call_statuses s
                ON s.id = w.status_id
            LEFT JOIN welcome_call_substatuses ss
                ON ss.id = w.substatus_id
            WHERE w.chassis_number = ?
            LIMIT 1
        `, [chassisNumber]);

        res.json({
            success: true,
            welcomeCall: rows[0] || null,
        });

    } catch (error) {
        console.error("Get welcome call error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to load welcome call",
        });
    }
};

// SAVE WELCOME CALL + SHARED HISTORY
const saveWelcomeCall = async (req, res) => {
    let connection;
    let transactionStarted = false;

    try {
        const chassisNumber = String(req.params.chassisNumber || "")
            .trim()
            .toUpperCase();

        const {
            statusId,
            substatusId,
            callStatus,
            contactDate,
            followupDate,
            shieldEndDate,
            rsaEndDate,
            phoneNumber,
            pincode,
            presentDistrict,
            customerVoice,

        } = req.body;

        if (!chassisNumber) {
            return res.status(400).json({
                success: false,
                message: "Chassis number is required",
            });
        }

        const cleanStatusId = statusId ? Number(statusId) : null;
        const cleanSubstatusId = substatusId ? Number(substatusId) : null;
        const cleanCallStatus = String(callStatus || "").trim();
        const cleanShieldEndDate = shieldEndDate || null;
        const cleanRsaEndDate = rsaEndDate || null;

        const allowedWelcomeCallStatuses = [
            "Due",
            "Feedback",
            "Concern",
            "Follow-up",
            "Satisfied",
        ];

        if (!allowedWelcomeCallStatuses.includes(cleanCallStatus)) {
            return res.status(400).json({
                success: false,
                message: "Select a valid Welcome Call status",
            });
        }

        if (cleanSubstatusId && !cleanStatusId) {
            return res.status(400).json({
                success: false,
                message: "Select Welcome Status before Substatus",
            });
        }

        const cleanPhone = String(phoneNumber || "").replace(/\D/g, "");
        const cleanPincode = String(pincode || "").replace(/\D/g, "");

        const KERALA_DISTRICTS = [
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

        const cleanPresentDistrict =
            String(presentDistrict || "").trim() || null;

        if (
            cleanPresentDistrict &&
            !KERALA_DISTRICTS.includes(cleanPresentDistrict)
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid present district",
            });
        }

        const cleanVoice = String(customerVoice || "").trim() || null;



        const cleanContactDate = contactDate || null;
        const cleanFollowupDate = followupDate || null;

        if (cleanPhone && !/^\d{10}$/.test(cleanPhone)) {
            return res.status(400).json({
                success: false,
                message: "Mobile number must contain exactly 10 digits",
            });
        }

        if (cleanPincode && !/^\d{6}$/.test(cleanPincode)) {
            return res.status(400).json({
                success: false,
                message: "Pincode must contain exactly 6 digits",
            });
        }

        const validDate = (value) => {
            if (value === null) return true;

            if (
                typeof value !== "string" ||
                !/^\d{4}-\d{2}-\d{2}$/.test(value)
            ) {
                return false;
            }

            const [y, m, d] = value.split("-").map(Number);
            const date = new Date(Date.UTC(y, m - 1, d));

            return (
                date.getUTCFullYear() === y &&
                date.getUTCMonth() === m - 1 &&
                date.getUTCDate() === d
            );
        };

        if (
            !validDate(cleanContactDate) ||
            !validDate(cleanFollowupDate) ||
            !validDate(cleanShieldEndDate) ||
            !validDate(cleanRsaEndDate)
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid date",
            });
        }

        if (cleanCallStatus === "Follow-up" && !cleanFollowupDate) {
            return res.status(400).json({
                success: false,
                message: "Follow-up date is required for Follow-up status",
            });
        }

        connection = await pool.getConnection();
        await connection.beginTransaction();
        transactionStarted = true;

        // Create shared history parent if it does not exist
        await connection.query(`
            INSERT IGNORE INTO chassis_call_cases (chassis_number)
            VALUES (?)
        `, [chassisNumber]);

        const [parentRows] = await connection.query(`
            SELECT id
            FROM chassis_call_cases
            WHERE chassis_number = ?
            LIMIT 1
            FOR UPDATE
        `, [chassisNumber]);

        if (!parentRows.length) {
            throw new Error("Unable to create shared chassis history parent");
        }

        const caseId = parentRows[0].id;

        // Validate welcome status
        if (cleanStatusId) {
            const [statusRows] = await connection.query(`
                SELECT id
                FROM welcome_call_statuses
                WHERE id = ? AND is_active = 1
            `, [cleanStatusId]);

            if (!statusRows.length) {
                await connection.rollback();
                transactionStarted = false;

                return res.status(400).json({
                    success: false,
                    message: "Selected Welcome Status is inactive or invalid",
                });
            }
        }

        // Validate welcome substatus
        if (cleanSubstatusId) {
            const [subRows] = await connection.query(`
                SELECT id
                FROM welcome_call_substatuses
                WHERE id = ?
                  AND status_id = ?
                  AND is_active = 1
            `, [cleanSubstatusId, cleanStatusId]);

            if (!subRows.length) {
                await connection.rollback();
                transactionStarted = false;

                return res.status(400).json({
                    success: false,
                    message: "Selected Welcome Substatus is invalid",
                });
            }
        }

        const [[statusRow]] = cleanStatusId
            ? await connection.query(
                "SELECT status_name FROM welcome_call_statuses WHERE id = ?",
                [cleanStatusId]
            )
            : [[{ status_name: null }]];

        const [[substatusRow]] = cleanSubstatusId
            ? await connection.query(
                "SELECT substatus_name FROM welcome_call_substatuses WHERE id = ?",
                [cleanSubstatusId]
            )
            : [[{ substatus_name: null }]];

        // Create Welcome Call record if it does not exist
        await connection.query(`
            INSERT IGNORE INTO chassis_welcome_calls
                (case_id, chassis_number)
            VALUES (?, ?)
        `, [caseId, chassisNumber]);

        // Lock existing Welcome Call record
        const [existingRows] = await connection.query(`
            SELECT
                w.*,
                s.status_name,
                ss.substatus_name,
                DATE_FORMAT(w.contact_date, '%Y-%m-%d') AS old_contact_date,
                DATE_FORMAT(w.followup_date, '%Y-%m-%d') AS old_followup_date,
                DATE_FORMAT(w.shield_end_date, '%Y-%m-%d') AS old_shield_end_date,
DATE_FORMAT(w.rsa_end_date, '%Y-%m-%d') AS old_rsa_end_date
            FROM chassis_welcome_calls w
            LEFT JOIN welcome_call_statuses s
                ON s.id = w.status_id
            LEFT JOIN welcome_call_substatuses ss
                ON ss.id = w.substatus_id
            WHERE w.chassis_number = ?
            LIMIT 1
            FOR UPDATE
        `, [chassisNumber]);

        const old = existingRows[0];

        // D+1 Remarks are read-only. Always preserve the existing database value.
        const cleanD1Remarks = old.d1_remarks || "";

        const oldValues = {
            status: old.status_name || null,
            substatus: old.substatus_name || null,
            callStatus: old.call_status || null,
            contactDate: old.old_contact_date || null,
            followupDate: old.old_followup_date || null,
            shieldEndDate: old.old_shield_end_date || null,
            rsaEndDate: old.old_rsa_end_date || null,
            phoneNumber: old.phone_number || null,
            pincode: old.pincode || null,
            presentDistrict: old.present_district || null,
            customerVoice: old.customer_voice || null,
            d1Remarks: old.d1_remarks || "",
        };

        const newValues = {
            status: statusRow?.status_name || null,
            substatus: substatusRow?.substatus_name || null,
            callStatus: cleanCallStatus,
            contactDate: cleanContactDate,
            followupDate: cleanFollowupDate,
            shieldEndDate: cleanShieldEndDate,
            rsaEndDate: cleanRsaEndDate,
            phoneNumber: cleanPhone || null,
            pincode: cleanPincode || null,
            presentDistrict: cleanPresentDistrict,
            customerVoice: cleanVoice,
            d1Remarks: cleanD1Remarks,
        };

        // Detect changed fields
        const changedFields = [];

        if (old.status_id !== cleanStatusId) {
            changedFields.push("welcomeStatus");
        }

        if (old.substatus_id !== cleanSubstatusId) {
            changedFields.push("welcomeSubstatus");
        }

        if (oldValues.callStatus !== newValues.callStatus) {
            changedFields.push("callStatus");
        }

        if (oldValues.contactDate !== newValues.contactDate) {
            changedFields.push("contactDate");
        }

        if (oldValues.followupDate !== newValues.followupDate) {
            changedFields.push("followupDate");
        }

        if (oldValues.shieldEndDate !== newValues.shieldEndDate) {
            changedFields.push("shieldEndDate");
        }

        if (oldValues.rsaEndDate !== newValues.rsaEndDate) {
            changedFields.push("rsaEndDate");
        }

        if (oldValues.phoneNumber !== newValues.phoneNumber) {
            changedFields.push("phoneNumber");
        }

        if (oldValues.pincode !== newValues.pincode) {
            changedFields.push("pincode");
        }

        if (oldValues.presentDistrict !== newValues.presentDistrict) {
            changedFields.push("presentDistrict");
        }

        if (oldValues.customerVoice !== newValues.customerVoice) {
            changedFields.push("customerVoice");
        }

        if (oldValues.d1Remarks !== newValues.d1Remarks) {
            changedFields.push("d1Remarks");
        }

        const updatedBy = String(req.user.id);
        const updatedByName =
            req.user.name || req.user.fullName || "Unknown";

        // Update Welcome Call
        await connection.query(`
            UPDATE chassis_welcome_calls
            SET
                status_id = ?,
                substatus_id = ?,
                call_status = ?,
                contact_date = ?,
                followup_date = ?,
                shield_end_date = ?,
rsa_end_date = ?,
                phone_number = ?,
                pincode = ?,
                present_district = ?,
                customer_voice = ?,
                d1_remarks = ?,
                updated_by = ?,
                updated_by_name = ?,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
        `, [
            cleanStatusId,
            cleanSubstatusId,
            cleanCallStatus,
            cleanContactDate,
            cleanFollowupDate,
            cleanShieldEndDate,
            cleanRsaEndDate,
            cleanPhone || null,
            cleanPincode || null,
            cleanPresentDistrict,
            cleanVoice,
            cleanD1Remarks,
            updatedBy,
            updatedByName,
            old.id,
        ]);

        // Track user who handles this Welcome Call
        await connection.query(`
            INSERT INTO chassis_call_case_users
                (case_id, user_id)
            VALUES (?, ?)
            ON DUPLICATE KEY UPDATE
                last_updated_at = CURRENT_TIMESTAMP
        `, [caseId, Number(req.user.id)]);

        // Save history only when something changed
        if (changedFields.length > 0) {
            await connection.query(`
                INSERT INTO chassis_call_history (
                    case_id,
                    chassis_number,
                    call_type,
                    old_status,
                    new_status,
                    old_substatus,
                    new_substatus,
                    old_call_status,
                    new_call_status,
                    old_contact_date,
                    new_contact_date,
                    old_followup_date,
                    new_followup_date,
                    old_shield_end_date,
new_shield_end_date,
old_rsa_end_date,
new_rsa_end_date,
                    old_phone_number,
                    new_phone_number,
                    old_pincode,
                    new_pincode,
                    old_present_district,
new_present_district,
                    old_customer_voice,
                    new_customer_voice,
                    old_d1_remarks,
                    new_d1_remarks,
                    changed_fields,
                    updated_by,
                    updated_by_name
                ) VALUES (
    ?, ?, 'WELCOME',
    ?, ?, ?, ?, ?, ?,
    ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
    ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
)
            `, [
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
                oldValues.shieldEndDate,
                newValues.shieldEndDate,
                oldValues.rsaEndDate,
                newValues.rsaEndDate,
                oldValues.phoneNumber,
                newValues.phoneNumber,
                oldValues.pincode,
                newValues.pincode,
                oldValues.presentDistrict,
                newValues.presentDistrict,
                oldValues.customerVoice,
                newValues.customerVoice,
                oldValues.d1Remarks,
                newValues.d1Remarks,
                JSON.stringify(changedFields),
                updatedBy,
                updatedByName,
            ]);
        }

        await connection.commit();
        transactionStarted = false;

        res.json({
            success: true,
            message: "Welcome Call saved successfully",
            changedFields,
        });

    } catch (error) {
        if (connection && transactionStarted) {
            await connection.rollback();
        }

        console.error("Save welcome call error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to save Welcome Call",
        });

    } finally {
        if (connection) {
            connection.release();
        }
    }
};


// GET WELCOME FOLLOW-UP SUMMARY
const getWelcomeFollowupSummary = async (req, res) => {
    try {
        await syncWelcomeCallDueStatuses();

        const isAdmin = req.user.role === "admin";
        const isManager = req.user.role === "manager";

        const where = [];
        const params = [];



        // ADMIN: optionally filter by selected user.
        if (isAdmin && req.query.updatedBy) {
            const updatedBy = Number(req.query.updatedBy);

            if (!Number.isInteger(updatedBy) || updatedBy <= 0) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid user ID",
                });
            }

            where.push(`
                EXISTS (
                    SELECT 1
                    FROM chassis_call_case_users cu
                    WHERE cu.case_id = w.case_id
                      AND cu.user_id = ?
                )
            `);

            params.push(updatedBy);
        }

        // MANAGER: only Welcome Calls handled by active telecallers
        // in the manager's assigned branches.
        if (isManager) {
            const branchIds = await getManagerBranchIds(req.user.id);

            if (!branchIds.length) {
                return res.json({
                    success: true,
                    summary: {
                        total: 0,
                        due: 0,
                        completed: 0,
                    },
                });
            }

            const selectedUserId = req.query.updatedBy
                ? Number(req.query.updatedBy)
                : null;

            if (
                selectedUserId !== null &&
                (!Number.isInteger(selectedUserId) || selectedUserId <= 0)
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid telecaller ID",
                });
            }

            const placeholders = branchIds.map(() => "?").join(",");

            // Validate selected telecaller belongs to manager's branches.
            if (selectedUserId !== null) {
                const [validUsers] = await pool.query(
                    `
                    SELECT id
                    FROM users
                    WHERE id = ?
                      AND role = 'user'
                      AND is_active = 1
                      AND branch_id IN (${placeholders})
                    LIMIT 1
                    `,
                    [selectedUserId, ...branchIds]
                );

                if (!validUsers.length) {
                    return res.status(403).json({
                        success: false,
                        message: "You cannot access this telecaller",
                    });
                }
            }

            const selectedFilter =
                selectedUserId !== null
                    ? "AND cu.user_id = ?"
                    : "";

            where.push(`
                EXISTS (
                    SELECT 1
                    FROM chassis_call_case_users cu
                    INNER JOIN users handled_user
                        ON handled_user.id = cu.user_id
                    WHERE cu.case_id = w.case_id
                      AND handled_user.role = 'user'
                      AND handled_user.is_active = 1
                      AND handled_user.branch_id IN (${placeholders})
                      ${selectedFilter}
                )
            `);

            params.push(...branchIds);

            if (selectedUserId !== null) {
                params.push(selectedUserId);
            }

        } else if (!isAdmin) {
            // NORMAL USER: only Welcome Calls they have handled.
            where.push(`
                EXISTS (
                    SELECT 1
                    FROM chassis_call_case_users cu
                    WHERE cu.case_id = w.case_id
                      AND cu.user_id = ?
                )
            `);

            params.push(Number(req.user.id));
        }

        const whereSQL = where.length
            ? `WHERE ${where.join(" AND ")}`
            : "";

        const [rows] = await pool.query(
            `
            SELECT
                COUNT(*) AS total,

                COALESCE(
                    SUM(
                        w.call_status IN (
                            'Due',
                            'Feedback',
                            'Concern',
                            'Follow-up'
                        )
                    ),
                    0
                ) AS due,

                COALESCE(
                    SUM(w.call_status = 'Satisfied'),
                    0
                ) AS completed

            FROM chassis_welcome_calls w

            ${whereSQL}
            `,
            params
        );

        const summary = rows[0];

        return res.json({
            success: true,
            summary: {
                total: Number(summary.total),
                due: Number(summary.due),
                completed: Number(summary.completed),
            },
        });

    } catch (error) {
        console.error("Welcome follow-up summary error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to load Welcome Call summary",
        });
    }
};

// GET WELCOME FOLLOW-UP RECORDS
const getWelcomeFollowups = async (req, res) => {
    try {
        await syncWelcomeCallDueStatuses();

        const page = Math.max(
            1,
            parseInt(req.query.page, 10) || 1
        );

        const limit = Math.min(
            100,
            Math.max(1, parseInt(req.query.limit, 10) || 25)
        );

        const offset = (page - 1) * limit;

        const view = req.query.view || "due";
        const status = req.query.status;

        const isAdmin = req.user.role === "admin";
        const isManager = req.user.role === "manager";

        if (!["due", "completed", "all"].includes(view)) {
            return res.status(400).json({
                success: false,
                message: "Invalid Welcome Call dashboard view",
            });
        }

        const allowedStatuses = [
            "Due",
            "Feedback",
            "Concern",
            "Follow-up",
            "Satisfied",
        ];

        if (status && !allowedStatuses.includes(status)) {
            return res.status(400).json({
                success: false,
                message: "Invalid Welcome Call status",
            });
        }

        if (
            (view === "due" && status === "Satisfied") ||
            (view === "completed" && status && status !== "Satisfied")
        ) {
            return res.status(400).json({
                success: false,
                message: "Welcome Call status does not match dashboard view",
            });
        }

        const followupDate = req.query.followupDate || null;
        const contactDate = req.query.contactDate || null;

        if (followupDate && !isValidDateOnly(followupDate)) {
            return res.status(400).json({
                success: false,
                message: "Invalid follow-up date",
            });
        }

        if (contactDate && !isValidDateOnly(contactDate)) {
            return res.status(400).json({
                success: false,
                message: "Invalid contact date",
            });
        }

        const where = [];
        const params = [];



        // MANAGER: only Welcome Calls handled by active telecallers
        // belonging to the manager's assigned branches.
        if (isManager) {
            const branchIds = await getManagerBranchIds(req.user.id);

            if (!branchIds.length) {
                return res.json({
                    success: true,
                    followups: [],
                    pagination: {
                        page,
                        limit,
                        total: 0,
                        totalPages: 0,
                    },
                });
            }

            const selectedUserId = req.query.updatedBy
                ? Number(req.query.updatedBy)
                : null;

            if (
                selectedUserId !== null &&
                (!Number.isInteger(selectedUserId) || selectedUserId <= 0)
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid telecaller ID",
                });
            }

            const placeholders = branchIds.map(() => "?").join(",");

            // Validate selected telecaller belongs to manager's branches.
            if (selectedUserId !== null) {
                const [validUsers] = await pool.query(
                    `
                    SELECT id
                    FROM users
                    WHERE id = ?
                      AND role = 'user'
                      AND is_active = 1
                      AND branch_id IN (${placeholders})
                    LIMIT 1
                    `,
                    [selectedUserId, ...branchIds]
                );

                if (!validUsers.length) {
                    return res.status(403).json({
                        success: false,
                        message: "You cannot access this telecaller",
                    });
                }
            }

            const selectedFilter =
                selectedUserId !== null
                    ? "AND cu.user_id = ?"
                    : "";

            where.push(`
                EXISTS (
                    SELECT 1
                    FROM chassis_call_case_users cu
                    INNER JOIN users handled_user
                        ON handled_user.id = cu.user_id
                    WHERE cu.case_id = w.case_id
                      AND handled_user.role = 'user'
                      AND handled_user.is_active = 1
                      AND handled_user.branch_id IN (${placeholders})
                      ${selectedFilter}
                )
            `);

            params.push(...branchIds);

            if (selectedUserId !== null) {
                params.push(selectedUserId);
            }

        } else if (!isAdmin) {
            // NORMAL USER: only Welcome Calls they have handled.
            where.push(`
                EXISTS (
                    SELECT 1
                    FROM chassis_call_case_users cu
                    WHERE cu.case_id = w.case_id
                      AND cu.user_id = ?
                )
            `);

            params.push(Number(req.user.id));
        }

        // ADMIN: optionally filter by selected user.
        if (isAdmin && req.query.updatedBy) {
            const updatedBy = Number(req.query.updatedBy);

            if (!Number.isInteger(updatedBy) || updatedBy <= 0) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid user ID",
                });
            }

            where.push(`
                EXISTS (
                    SELECT 1
                    FROM chassis_call_case_users cu
                    WHERE cu.case_id = w.case_id
                      AND cu.user_id = ?
                )
            `);

            params.push(updatedBy);
        }

        // Dashboard view filter.
        if (view === "due") {
            where.push(
                "w.call_status IN ('Due', 'Feedback', 'Concern', 'Follow-up')"
            );
        } else if (view === "completed") {
            where.push("w.call_status = 'Satisfied'");
        }

        // Individual status filter.
        if (status) {
            where.push("w.call_status = ?");
            params.push(status);
        }

        // Date filters.
        if (followupDate) {
            where.push("w.followup_date = ?");
            params.push(followupDate);
        }

        if (contactDate) {
            where.push("w.contact_date = ?");
            params.push(contactDate);
        }

        const whereSQL = where.length
            ? `WHERE ${where.join(" AND ")}`
            : "";

        const [followups] = await pool.query(
            `
            SELECT
                w.id,
                w.case_id,
                w.chassis_number,
                w.status_id,
                w.substatus_id,

                s.status_name,
                ss.substatus_name,

                w.call_status,

                DATE_FORMAT(
                    w.contact_date, '%Y-%m-%d'
                ) AS contact_date,

                DATE_FORMAT(
                    w.followup_date, '%Y-%m-%d'
                ) AS followup_date,

                w.phone_number,
                w.pincode,
                w.customer_voice,

                w.updated_by,
                w.updated_by_name,

                ub.branch_name AS updated_by_branch_name,
                ub.branch_short AS updated_by_branch_short,

                w.updated_at

            FROM chassis_welcome_calls w

            LEFT JOIN welcome_call_statuses s
                ON s.id = w.status_id

            LEFT JOIN welcome_call_substatuses ss
                ON ss.id = w.substatus_id

            LEFT JOIN users updated_user
                ON updated_user.id = CAST(
                    w.updated_by AS UNSIGNED
                )

            LEFT JOIN branch_master ub
                ON ub.id = updated_user.branch_id

            ${whereSQL}

            ORDER BY
                CASE
                    WHEN w.call_status IN (
                        'Due',
                        'Feedback',
                        'Concern',
                        'Follow-up'
                    )
                    THEN w.followup_date IS NULL
                    ELSE 0
                END ASC,

                CASE
                    WHEN w.call_status IN (
                        'Due',
                        'Feedback',
                        'Concern',
                        'Follow-up'
                    )
                    THEN w.followup_date
                    ELSE NULL
                END ASC,

                w.updated_at DESC,
                w.id DESC

            LIMIT ? OFFSET ?
            `,
            [...params, limit, offset]
        );

        const [countRows] = await pool.query(
            `
            SELECT COUNT(*) AS total
            FROM chassis_welcome_calls w
            ${whereSQL}
            `,
            params
        );

        const total = Number(countRows[0].total);

        return res.json({
            success: true,
            followups,
            pagination: {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit),
            },
        });

    } catch (error) {
        console.error("Get Welcome follow-ups error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to load Welcome Call follow-ups",
        });
    }
};


// ======================================================
// SA CALL FOLLOW-UP DASHBOARD
// ======================================================

// Build role-based access conditions for SA Calls.
const getSAAccessConditions = async (req) => {
    const where = [];
    const params = [];

    const isAdmin = req.user.role === "admin";
    const isManager = req.user.role === "manager";

    if (isAdmin && req.query.updatedBy) {
        const userId = Number(req.query.updatedBy);

        if (!Number.isInteger(userId) || userId <= 0) {
            throw new Error("INVALID_USER_ID");
        }

        where.push(`
            EXISTS (
                SELECT 1
                FROM chassis_call_case_users cu
                WHERE cu.case_id = sa.case_id
                  AND cu.user_id = ?
            )
        `);

        params.push(userId);
    }

    if (isManager) {
        const branchIds = await getManagerBranchIds(req.user.id);

        if (!branchIds.length) {
            return {
                where: ["1 = 0"],
                params: [],
            };
        }

        const selectedUserId = req.query.updatedBy
            ? Number(req.query.updatedBy)
            : null;

        if (
            selectedUserId !== null &&
            (!Number.isInteger(selectedUserId) || selectedUserId <= 0)
        ) {
            throw new Error("INVALID_USER_ID");
        }

        const placeholders = branchIds.map(() => "?").join(",");

        if (selectedUserId !== null) {
            const [validUsers] = await pool.query(
                `
                SELECT id
                FROM users
                WHERE id = ?
                  AND role = 'user'
                  AND is_active = 1
                  AND branch_id IN (${placeholders})
                LIMIT 1
                `,
                [selectedUserId, ...branchIds]
            );

            if (!validUsers.length) {
                throw new Error("INVALID_TELECALLER_ACCESS");
            }
        }

        const selectedFilter = selectedUserId !== null
            ? "AND cu.user_id = ?"
            : "";

        where.push(`
            EXISTS (
                SELECT 1
                FROM chassis_call_case_users cu
                INNER JOIN users handled_user
                    ON handled_user.id = cu.user_id
                WHERE cu.case_id = sa.case_id
                  AND handled_user.role = 'user'
                  AND handled_user.is_active = 1
                  AND handled_user.branch_id IN (${placeholders})
                  ${selectedFilter}
            )
        `);

        params.push(...branchIds);

        if (selectedUserId !== null) {
            params.push(selectedUserId);
        }
    } else if (!isAdmin) {
        where.push(`
            EXISTS (
                SELECT 1
                FROM chassis_call_case_users cu
                WHERE cu.case_id = sa.case_id
                  AND cu.user_id = ?
            )
        `);

        params.push(Number(req.user.id));
    }

    return { where, params };
};


// GET SA CALL SUMMARY
const getSAFollowupSummary = async (req, res) => {
    try {
        const { where, params } =
            await getSAAccessConditions(req);

        const whereSQL = where.length
            ? `WHERE ${where.join(" AND ")}`
            : "";

        const [rows] = await pool.query(
            `
            SELECT
                COUNT(*) AS total,

                COALESCE(
                    SUM(
                        sa.call_status IN ('Complaint', 'Follow-up')
                    ), 0
                ) AS due,

                COALESCE(
                    SUM(sa.call_status = 'Closed'), 0
                ) AS completed,

                COALESCE(
                    SUM(sa.call_status = 'Complaint'), 0
                ) AS complaints,

                COALESCE(
                    SUM(sa.call_status = 'Follow-up'), 0
                ) AS followups

            FROM chassis_sa_calls sa
            ${whereSQL}
            `,
            params
        );

        const summary = rows[0];

        return res.json({
            success: true,
            summary: {
                total: Number(summary.total),
                due: Number(summary.due),
                completed: Number(summary.completed),
                complaints: Number(summary.complaints),
                followups: Number(summary.followups),
            },
        });

    } catch (error) {
        console.error("SA follow-up summary error:", error);

        const status =
            error.message === "INVALID_USER_ID" ? 400 :
                error.message === "INVALID_TELECALLER_ACCESS" ? 403 : 500;

        return res.status(status).json({
            success: false,
            message:
                status === 400 ? "Invalid user ID" :
                    status === 403 ? "You cannot access this telecaller" :
                        "Unable to load SA Call summary",
        });
    }
};


// GET SA CALL FOLLOW-UP RECORDS
const getSAFollowups = async (req, res) => {
    try {
        const page = Math.max(
            1,
            parseInt(req.query.page, 10) || 1
        );

        const limit = Math.min(
            100,
            Math.max(1, parseInt(req.query.limit, 10) || 25)
        );

        const offset = (page - 1) * limit;

        const view = req.query.view || "due";
        const status = req.query.status || "";

        if (!["due", "completed", "all"].includes(view)) {
            return res.status(400).json({
                success: false,
                message: "Invalid SA Call dashboard view",
            });
        }

        const allowedStatuses = [
            "Closed",
            "Complaint",
            "Follow-up",
        ];

        if (status && !allowedStatuses.includes(status)) {
            return res.status(400).json({
                success: false,
                message: "Invalid SA Call status",
            });
        }

        if (
            (view === "due" && status === "Closed") ||
            (view === "completed" && status && status !== "Closed")
        ) {
            return res.status(400).json({
                success: false,
                message: "SA Call status does not match dashboard view",
            });
        }

        const { where, params } =
            await getSAAccessConditions(req);

        if (view === "due") {
            where.push(
                "sa.call_status IN ('Complaint', 'Follow-up')"
            );
        } else if (view === "completed") {
            where.push("sa.call_status = 'Closed'");
        }

        if (status) {
            where.push("sa.call_status = ?");
            params.push(status);
        }

        const followupDate = req.query.followupDate || null;
        const contactDate = req.query.contactDate || null;

        const bookingDate = req.query.bookingDate || null;

        if (bookingDate && !isValidDateOnly(bookingDate)) {
            return res.status(400).json({
                success: false,
                message: "Invalid booking date",
            });
        }

        if (followupDate) {
            if (!isValidDateOnly(followupDate)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid follow-up date",
                });
            }

            where.push("sa.followup_date = ?");
            params.push(followupDate);
        }

        if (contactDate) {
            if (!isValidDateOnly(contactDate)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid contact date",
                });
            }

            where.push("sa.contact_date = ?");
            params.push(contactDate);
        }

        if (bookingDate) {
            where.push("cc.booking_date = ?");
            params.push(bookingDate);
        }

        const whereSQL = where.length
            ? `WHERE ${where.join(" AND ")}`
            : "";

        const [followups] = await pool.query(
            `
            SELECT
                sa.id,
                sa.case_id,
                sa.chassis_number,
                sa.status_id,
                sa.substatus_id,

                s.status_name,
                ss.substatus_name,

                sa.call_status,

                DATE_FORMAT(
                    sa.contact_date, '%Y-%m-%d'
                ) AS contact_date,

                DATE_FORMAT(
                    sa.followup_date, '%Y-%m-%d'
                ) AS followup_date,

                DATE_FORMAT(
    cc.booking_date, '%Y-%m-%d'
) AS booking_date,

                sa.phone_number,
                sa.pincode,
                sa.sa_remarks,

                sa.updated_by,
                sa.updated_by_name,

                ub.branch_name AS updated_by_branch_name,
                ub.branch_short AS updated_by_branch_short,

                sa.updated_at

            FROM chassis_sa_calls sa

LEFT JOIN chassis_call_cases cc
    ON cc.id = sa.case_id

            LEFT JOIN sa_call_statuses s
                ON s.id = sa.status_id

            LEFT JOIN sa_call_substatuses ss
                ON ss.id = sa.substatus_id

            LEFT JOIN users updated_user
                ON updated_user.id = CAST(
                    sa.updated_by AS UNSIGNED
                )

            LEFT JOIN branch_master ub
                ON ub.id = updated_user.branch_id

            ${whereSQL}

            ORDER BY
                CASE
                    WHEN sa.call_status IN ('Complaint', 'Follow-up')
                    THEN sa.followup_date IS NULL
                    ELSE 0
                END ASC,

                CASE
                    WHEN sa.call_status IN ('Complaint', 'Follow-up')
                    THEN sa.followup_date
                    ELSE NULL
                END ASC,

                sa.updated_at DESC,
                sa.id DESC

            LIMIT ? OFFSET ?
            `,
            [...params, limit, offset]
        );

        const [countRows] = await pool.query(
            `
    SELECT COUNT(*) AS total
    FROM chassis_sa_calls sa

    LEFT JOIN chassis_call_cases cc
        ON cc.id = sa.case_id

    ${whereSQL}
    `,
            params
        );

        const total = Number(countRows[0].total);

        return res.json({
            success: true,
            followups,
            pagination: {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit),
            },
        });

    } catch (error) {
        console.error("Get SA follow-ups error:", error);

        const status =
            error.message === "INVALID_USER_ID" ? 400 :
                error.message === "INVALID_TELECALLER_ACCESS" ? 403 : 500;

        return res.status(status).json({
            success: false,
            message:
                status === 400 ? "Invalid user ID" :
                    status === 403 ? "You cannot access this telecaller" :
                        "Unable to load SA Call follow-ups",
        });
    }
};






module.exports = {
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

    // Follow-up Dashboard APIs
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

};
