
const { pool } = require("../config/db");

// --------------------------------------------------
// COMMON HELPERS
// --------------------------------------------------

const getAllowedBranchCondition = (req, alias = "p") => {
    if (req.psfIsAdmin) {
        return { sql: "", params: [] };
    }

    const branchIds = (req.psfBranchIds || [])
        .map(Number)
        .filter(id => Number.isInteger(id) && id > 0);

    if (!branchIds.length) {
        const error = new Error("No branches assigned to this account.");
        error.statusCode = 403;
        throw error;
    }

    return {
        sql: ` AND ${alias}.branch_id IN (${branchIds.map(() => "?").join(",")})`,
        params: branchIds,
    };
};

const isValidDate = value => {
    if (!value) return true;
    if (typeof value !== "string") return false;

    return (
        /^\d{4}-\d{2}-\d{2}$/.test(value) &&
        !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) &&
        new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value
    );
};

const getAccessibleRecord = async (connection, req, recordId) => {
    const branch = getAllowedBranchCondition(req);

    const [rows] = await connection.query(
        `
        SELECT p.id, p.branch_id
        FROM psf_records p
        WHERE p.id = ?
        ${branch.sql}
        LIMIT 1
        `,
        [recordId, ...branch.params]
    );

    return rows[0] || null;
};

// --------------------------------------------------
// CREATE CALL / FOLLOW-UP
// POST /api/psf/records/:id/call
// --------------------------------------------------

const createPsfCall = async (req, res) => {
    let connection;

    try {
        const recordId = Number(req.params.id);
        const userId = Number(req.user.id);

        if (!Number.isInteger(recordId) || recordId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid PSF record ID.",
            });
        }

        const {
            callDate,
            followupDate,
            phoneNumber,
            customerVoice,
            remarks,
            messageToBeSent,
            concernTypeId,
            complaintStatus,
        } = req.body;

        // Automatically determine action type.
        const actionType = followupDate ? "Follow-up" : "Call";

        // Validate dates.
        if (!isValidDate(callDate) || !isValidDate(followupDate)) {
            return res.status(400).json({
                success: false,
                message: "Dates must use YYYY-MM-DD format.",
            });
        }

        if (followupDate && !callDate) {
            return res.status(400).json({
                success: false,
                message: "Call date is required when entering a follow-up date.",
            });
        }

        if (followupDate && followupDate < callDate) {
            return res.status(400).json({
                success: false,
                message: "Follow-up date cannot be before the call date.",
            });
        }

        // Validate concern type ID.
        if (
            concernTypeId !== undefined &&
            concernTypeId !== null &&
            concernTypeId !== "" &&
            (!Number.isInteger(Number(concernTypeId)) ||
                Number(concernTypeId) <= 0)
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid concern type ID.",
            });
        }

        // Validate message-to-be-sent.
        // Adjust these values if your database uses a different format.
        if (
            messageToBeSent !== undefined &&
            messageToBeSent !== null &&
            messageToBeSent !== "" &&
            !["Yes", "No"].includes(messageToBeSent)
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid message-to-be-sent value.",
            });
        }

        if (
            phoneNumber !== undefined &&
            phoneNumber !== null &&
            String(phoneNumber).length > 20
        ) {
            return res.status(400).json({
                success: false,
                message: "Phone number is too long.",
            });
        }

        connection = await pool.getConnection();
        await connection.beginTransaction();

        // Check branch access.
        const record = await getAccessibleRecord(
            connection,
            req,
            recordId
        );

        if (!record) {
            await connection.rollback();

            return res.status(404).json({
                success: false,
                message: "PSF record not found or you do not have access.",
            });
        }

        // Lock the record to prevent concurrent updates.
        const [currentRows] = await connection.query(
            `
            SELECT
                type_of_concern_id,
                complaint_status
            FROM psf_records
            WHERE id = ?
            FOR UPDATE
            `,
            [recordId]
        );

        if (!currentRows.length) {
            await connection.rollback();

            return res.status(404).json({
                success: false,
                message: "PSF record not found.",
            });
        }

        const current = currentRows[0];

        const newConcernId =
            concernTypeId === undefined
                ? current.type_of_concern_id
                : concernTypeId === null || concernTypeId === ""
                    ? null
                    : Number(concernTypeId);

        // Verify selected concern type.
        if (newConcernId !== null) {
            const [concernRows] = await connection.query(
                `
                SELECT id
                FROM psf_type_of_concerns
                WHERE id = ? AND is_active = 1
                LIMIT 1
                `,
                [newConcernId]
            );

            if (!concernRows.length) {
                await connection.rollback();

                return res.status(400).json({
                    success: false,
                    message: "Concern type not found or inactive.",
                });
            }
        }

        const newStatus =
            complaintStatus === undefined
                ? current.complaint_status
                : complaintStatus;

        if (
            newStatus !== null &&
            (typeof newStatus !== "string" ||
                newStatus.trim().length > 100)
        ) {
            await connection.rollback();

            return res.status(400).json({
                success: false,
                message: "Complaint status must be a string of up to 100 characters.",
            });
        }

        // Assign follow-up to the employee who entered it.
        const assignedUser = followupDate ? userId : null;
        const followupStatus = followupDate ? "Pending" : null;

        // Save call history.
        const [historyResult] = await connection.query(
            `
            INSERT INTO psf_call_history (
                psf_record_id,
                action_type,
                old_concern_type_id,
                new_concern_type_id,
                old_complaint_status,
                new_complaint_status,
                call_date,
                followup_date,
                phone_number,
                customer_voice,
                remarks,
                message_to_be_sent,
                handled_by,
                followup_assigned_to,
                followup_status
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `,
            [
                recordId,
                actionType,
                current.type_of_concern_id,
                newConcernId,
                current.complaint_status,
                newStatus,
                callDate || null,
                followupDate || null,
                phoneNumber || null,
                customerVoice || null,
                remarks || null,
                messageToBeSent || null,
                userId,
                assignedUser,
                followupStatus,
            ]
        );

        // Update current PSF record state.
        await connection.query(
            `
            UPDATE psf_records
            SET
                type_of_concern_id = ?,
                complaint_status = ?,
                call_date = COALESCE(?, call_date),
                message_to_be_sent = COALESCE(?, message_to_be_sent),
                call_by = ?,
                updated_by = ?,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
            `,
            [
                newConcernId,
                newStatus,
                callDate || null,
                messageToBeSent === undefined || messageToBeSent === ""
                    ? null
                    : messageToBeSent,
                userId,
                userId,
                recordId,
            ]
        );

        await connection.commit();

        return res.status(201).json({
            success: true,
            message: "PSF call saved successfully.",
            data: {
                historyId: historyResult.insertId,
                psfRecordId: recordId,
                actionType,
                handledBy: userId,
                followupAssignedTo: assignedUser,
                followupStatus,
            },
        });

    } catch (error) {
        if (connection) {
            try {
                await connection.rollback();
            } catch (rollbackError) {
                console.error("PSF call rollback error:", rollbackError);
            }
        }

        console.error("Create PSF call error:", error);

        return res.status(error.statusCode || 500).json({
            success: false,
            message: error.message || "Failed to save PSF call.",
        });
    } finally {
        if (connection) connection.release();
    }
};

// --------------------------------------------------
// GET CALL HISTORY
// GET /api/psf/records/:id/history
// --------------------------------------------------

const getPsfCallHistory = async (req, res) => {
    try {
        const recordId = Number(req.params.id);

        if (!Number.isInteger(recordId) || recordId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid PSF record ID.",
            });
        }

        const branch = getAllowedBranchCondition(req);

        const [recordRows] = await pool.query(
            `
            SELECT p.id
            FROM psf_records p
            WHERE p.id = ?
            ${branch.sql}
            LIMIT 1
            `,
            [recordId, ...branch.params]
        );

        if (!recordRows.length) {
            return res.status(404).json({
                success: false,
                message: "PSF record not found or you do not have access.",
            });
        }

        const [rows] = await pool.query(
            `
            SELECT
                h.*,
                handler.full_name AS handled_by_name,
                assigned.full_name AS followup_assigned_to_name,
                old_ct.name AS old_concern_name,
                new_ct.name AS new_concern_name

            FROM psf_call_history h

            INNER JOIN psf_records p
                ON p.id = h.psf_record_id

            LEFT JOIN users handler
                ON handler.id = h.handled_by

            LEFT JOIN users assigned
                ON assigned.id = h.followup_assigned_to

            LEFT JOIN psf_type_of_concerns old_ct
                ON old_ct.id = h.old_concern_type_id

            LEFT JOIN psf_type_of_concerns new_ct
                ON new_ct.id = h.new_concern_type_id

            WHERE h.psf_record_id = ?
            ${branch.sql}

            ORDER BY h.created_at DESC, h.id DESC
            `,
            [recordId, ...branch.params]
        );

        return res.json({
            success: true,
            data: rows,
        });

    } catch (error) {
        console.error("Get PSF history error:", error);

        return res.status(error.statusCode || 500).json({
            success: false,
            message: error.message || "Failed to fetch PSF history.",
        });
    }
};

// --------------------------------------------------
// GET FOLLOW-UPS
// GET /api/psf/follow-ups
// --------------------------------------------------

const getPsfFollowUps = async (req, res) => {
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

        const {
            tab = "all",
            employeeId,
            branchId,
            date,
        } = req.query;

        const search =
            typeof req.query.search === "string"
                ? req.query.search.trim()
                : "";

        const allowedTabs = [
            "all",
            "today",
            "overdue",
            "upcoming",
            "completed",
        ];

        if (!allowedTabs.includes(tab)) {
            return res.status(400).json({
                success: false,
                message: "Invalid follow-up tab.",
            });
        }

        const conditions = [
            "h.followup_date IS NOT NULL",
        ];

        const params = [];

        // Branch access.
        const branch = getAllowedBranchCondition(req);

        if (branch.sql) {
            conditions.push(branch.sql.replace(/^\s*AND\s*/, ""));
            params.push(...branch.params);
        }

        // Employee access.
        if (req.user.role === "user") {
            conditions.push("h.followup_assigned_to = ?");
            params.push(Number(req.user.id));

        } else if (employeeId !== undefined && employeeId !== "") {
            const selectedEmployee = Number(employeeId);

            if (
                !Number.isInteger(selectedEmployee) ||
                selectedEmployee <= 0
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid employee ID.",
                });
            }

            conditions.push("h.followup_assigned_to = ?");
            params.push(selectedEmployee);
        }

        // Optional branch filter.
        if (branchId !== undefined && branchId !== "") {
            const selectedBranch = Number(branchId);

            if (
                !Number.isInteger(selectedBranch) ||
                selectedBranch <= 0
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid branch ID.",
                });
            }

            if (
                !req.psfIsAdmin &&
                !branch.params.includes(selectedBranch)
            ) {
                return res.status(403).json({
                    success: false,
                    message: "You do not have access to this branch.",
                });
            }

            conditions.push("p.branch_id = ?");
            params.push(selectedBranch);
        }

        // Tab filters.
        if (tab === "today") {
            conditions.push(`
                h.followup_status = 'Pending'
                AND h.followup_date = CURDATE()
            `);

        } else if (tab === "overdue") {
            conditions.push(`
                h.followup_status = 'Pending'
                AND h.followup_date < CURDATE()
            `);

        } else if (tab === "upcoming") {
            conditions.push(`
                h.followup_status = 'Pending'
                AND h.followup_date > CURDATE()
            `);

        } else if (tab === "completed") {
            conditions.push("h.followup_status = 'Completed'");
        }

        // Optional exact date filter.
        if (date !== undefined && date !== "") {
            if (!isValidDate(date)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid date. Use YYYY-MM-DD.",
                });
            }

            conditions.push("h.followup_date = ?");
            params.push(date);
        }

        // Search.
        if (search) {
            const keyword = `%${search}%`;

            conditions.push(`
                (
                    p.chassis_no LIKE ?
                    OR p.ro_number LIKE ?
                    OR p.registration_number LIKE ?
                    OR p.customer_name LIKE ?
                    OR p.service_advisor_name LIKE ?
                    OR h.phone_number LIKE ?
                    OR h.remarks LIKE ?
                )
            `);

            params.push(
                keyword,
                keyword,
                keyword,
                keyword,
                keyword,
                keyword,
                keyword
            );
        }

        const whereClause = conditions.join(" AND ");

        // Total records.
        const [countRows] = await pool.query(
            `
            SELECT COUNT(*) AS total

            FROM psf_call_history h

            INNER JOIN psf_records p
                ON p.id = h.psf_record_id

            WHERE ${whereClause}
            `,
            params
        );

        const totalRecords = Number(countRows[0].total);
        const totalPages = Math.ceil(totalRecords / limit);

        // Follow-up records.
        const [rows] = await pool.query(
            `
            SELECT
                h.id AS history_id,
                h.psf_record_id,
                h.action_type,

                h.call_date,
                h.followup_date,
                h.followup_status,

                h.phone_number,
                h.customer_voice,
                h.remarks,
                h.message_to_be_sent,

                h.followup_assigned_to,
                assigned.full_name AS assigned_to_name,

                h.handled_by,
                handler.full_name AS handled_by_name,

                h.completed_by,
                completer.full_name AS completed_by_name,
                h.completed_at,

                p.chassis_no,
                p.ro_number,
                p.registration_number,
                p.customer_name,
                p.model,
                p.service_type,
                p.service_advisor_name,
                p.complaint_status,

                p.branch_id,
                b.branch_name,
                b.branch_short,

                ct.name AS concern_type_name,
                ct.section AS concern_section

            FROM psf_call_history h

            INNER JOIN psf_records p
                ON p.id = h.psf_record_id

            LEFT JOIN users assigned
                ON assigned.id = h.followup_assigned_to

            LEFT JOIN users handler
                ON handler.id = h.handled_by

            LEFT JOIN users completer
                ON completer.id = h.completed_by

            LEFT JOIN branch_master b
                ON b.id = p.branch_id

            LEFT JOIN psf_type_of_concerns ct
                ON ct.id = p.type_of_concern_id

            WHERE ${whereClause}

            ORDER BY
                CASE
                    WHEN h.followup_status = 'Pending'
                        AND h.followup_date < CURDATE() THEN 1

                    WHEN h.followup_status = 'Pending'
                        AND h.followup_date = CURDATE() THEN 2

                    WHEN h.followup_status = 'Pending'
                        AND h.followup_date > CURDATE() THEN 3

                    ELSE 4
                END,

                h.followup_date ASC,
                h.id DESC

            LIMIT ? OFFSET ?
            `,
            [...params, limit, offset]
        );

        return res.json({
            success: true,

            filters: {
                tab,
                employeeId: employeeId || null,
                branchId: branchId || null,
                search,
                date: date || null,
            },

            data: rows,

            pagination: {
                currentPage: page,
                limit,
                totalRecords,
                totalPages,
                hasNextPage: page < totalPages,
                hasPreviousPage: page > 1,
            },
        });

    } catch (error) {
        console.error("Get PSF follow-ups error:", error);

        return res.status(error.statusCode || 500).json({
            success: false,
            message: error.message || "Failed to fetch follow-ups.",
        });
    }
};

// --------------------------------------------------
// COMPLETE FOLLOW-UP
// PATCH /api/psf/follow-ups/:historyId/complete
// --------------------------------------------------

const completePsfFollowUp = async (req, res) => {
    let connection;

    try {
        const historyId = Number(req.params.historyId);
        const userId = Number(req.user.id);

        if (!Number.isInteger(historyId) || historyId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid follow-up ID.",
            });
        }

        connection = await pool.getConnection();
        await connection.beginTransaction();

        const branch = getAllowedBranchCondition(req);

        const [rows] = await connection.query(
            `
            SELECT
                h.id,
                h.followup_assigned_to,
                h.followup_status

            FROM psf_call_history h

            INNER JOIN psf_records p
                ON p.id = h.psf_record_id

            WHERE h.id = ?
            ${branch.sql}

            FOR UPDATE
            `,
            [historyId, ...branch.params]
        );

        if (!rows.length) {
            await connection.rollback();

            return res.status(404).json({
                success: false,
                message: "Follow-up not found or you do not have access.",
            });
        }

        const followup = rows[0];

        // Only the assigned employee can complete it.
        if (Number(followup.followup_assigned_to) !== userId) {
            await connection.rollback();

            return res.status(403).json({
                success: false,
                message: "Only the assigned employee can complete this follow-up.",
            });
        }

        if (followup.followup_status !== "Pending") {
            await connection.rollback();

            return res.status(400).json({
                success: false,
                message: "This follow-up is no longer pending.",
            });
        }

        await connection.query(
            `
            UPDATE psf_call_history
            SET
                followup_status = 'Completed',
                completed_by = ?,
                completed_at = CURRENT_TIMESTAMP
            WHERE id = ?
            `,
            [userId, historyId]
        );

        await connection.commit();

        return res.json({
            success: true,
            message: "Follow-up completed successfully.",
            data: {
                historyId,
                completedBy: userId,
                completedAt: new Date(),
            },
        });

    } catch (error) {
        if (connection) {
            try {
                await connection.rollback();
            } catch (rollbackError) {
                console.error("Follow-up rollback error:", rollbackError);
            }
        }

        console.error("Complete PSF follow-up error:", error);

        return res.status(error.statusCode || 500).json({
            success: false,
            message: error.message || "Failed to complete PSF follow-up.",
        });
    } finally {
        if (connection) connection.release();
    }
};

// --------------------------------------------------
// EXPORTS
// --------------------------------------------------

module.exports = {
    createPsfCall,
    getPsfCallHistory,
    getPsfFollowUps,
    completePsfFollowUp,
};
