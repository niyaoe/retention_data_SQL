
const { pool } = require("../config/db");

// --------------------------------------------------
// COMMON HELPERS
// --------------------------------------------------

const getBranchCondition = (req, requestedBranchId, params) => {
    if (req.psfIsAdmin) {
        if (requestedBranchId) {
            const branchId = Number(requestedBranchId);

            if (!Number.isInteger(branchId) || branchId <= 0) {
                const error = new Error("Invalid branch ID.");
                error.statusCode = 400;
                throw error;
            }

            params.push(branchId);
            return " AND p.branch_id = ?";
        }

        return "";
    }

    const allowedBranchIds = (req.psfBranchIds || [])
        .map(Number)
        .filter(id => Number.isInteger(id) && id > 0);

    if (requestedBranchId !== undefined && requestedBranchId !== "") {
        const branchId = Number(requestedBranchId);

        if (!Number.isInteger(branchId) || branchId <= 0) {
            const error = new Error("Invalid branch ID.");
            error.statusCode = 400;
            throw error;
        }

        if (!allowedBranchIds.includes(branchId)) {
            const error = new Error("You do not have access to this branch.");
            error.statusCode = 403;
            throw error;
        }

        params.push(branchId);
        return " AND p.branch_id = ?";
    }

    if (!allowedBranchIds.length) {
        const error = new Error("No branches assigned to this account.");
        error.statusCode = 403;
        throw error;
    }

    params.push(...allowedBranchIds);

    return ` AND p.branch_id IN (${allowedBranchIds.map(() => "?").join(",")})`;
};

const isValidDate = value => {
    if (value === null || value === "") return true;

    if (typeof value !== "string") return false;

    return (
        /^\d{4}-\d{2}-\d{2}$/.test(value) &&
        !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) &&
        new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value
    );
};

// --------------------------------------------------
// GET PSF RECORDS
// GET /api/psf/records
// --------------------------------------------------

const getPsfRecords = async (req, res) => {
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
            search,
            section,
            concernTypeId,
            complaintStatus,
            branchId,
        } = req.query;

        const searchText =
            typeof search === "string" ? search.trim() : "";

        const sectionText =
            typeof section === "string"
                ? section.trim().toLowerCase()
                : "";

        const statusText =
            typeof complaintStatus === "string"
                ? complaintStatus.trim()
                : "";

        // --------------------------------------------------
        // COMMON FILTERS
        // --------------------------------------------------

        const commonConditions = ["1 = 1"];
        const commonParams = [];

        const branchParams = [];

        const branchCondition = getBranchCondition(
            req,
            branchId,
            branchParams
        );

        if (branchCondition) {
            commonConditions.push(
                branchCondition.replace(/^ AND /, "")
            );

            commonParams.push(...branchParams);
        }

        // Search filter.
        if (searchText) {
            const keyword = `%${searchText}%`;

            commonConditions.push(`
                (
                    p.chassis_no LIKE ?
                    OR p.ro_number LIKE ?
                    OR p.registration_number LIKE ?
                    OR p.customer_name LIKE ?
                    OR p.user_name LIKE ?
                    OR p.service_advisor_name LIKE ?
                    OR p.user_mobile LIKE ?
                    OR p.owner_mobile LIKE ?
                )
            `);

            commonParams.push(
                keyword,
                keyword,
                keyword,
                keyword,
                keyword,
                keyword,
                keyword,
                keyword
            );
        }

        // Concern type filter.
        if (
            concernTypeId !== undefined &&
            concernTypeId !== ""
        ) {
            const id = Number(concernTypeId);

            if (!Number.isInteger(id) || id <= 0) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid concern type ID.",
                });
            }

            commonConditions.push("p.type_of_concern_id = ?");
            commonParams.push(id);
        }

        // Complaint status filter.
        if (statusText) {
            commonConditions.push(
                "LOWER(TRIM(p.complaint_status)) = LOWER(TRIM(?))"
            );

            commonParams.push(statusText);
        }

        const commonWhere = commonConditions.join(" AND ");

        // --------------------------------------------------
        // SECTION CLASSIFICATION
        // --------------------------------------------------

        const sectionConditions = {
            Open: `
                COALESCE(LOWER(TRIM(p.complaint_status)), '') IN ('', 'open')
                AND LOWER(TRIM(COALESCE(ct.section, ''))) = 'open'
                AND p.first_call_date IS NOT NULL
            `,

            Pending: `
                COALESCE(LOWER(TRIM(p.complaint_status)), '') <> 'closed'
                AND (
                    p.first_call_date IS NULL
                    OR LOWER(TRIM(COALESCE(ct.section, ''))) = 'pending'
                )
            `,

            Closed: `
                (
                    LOWER(TRIM(COALESCE(p.complaint_status, ''))) = 'closed'
                    OR LOWER(TRIM(COALESCE(ct.section, ''))) = 'closed'
                )
            `,
        };

        let selectedSection = null;

        if (sectionText) {
            selectedSection = Object.keys(sectionConditions).find(
                key => key.toLowerCase() === sectionText
            );

            if (!selectedSection) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid section. Use Open, Pending or Closed.",
                });
            }
        }

        // --------------------------------------------------
        // SECTION COUNTS
        // --------------------------------------------------

        const countPromises = Object.entries(sectionConditions).map(
            async ([name, condition]) => {
                const [rows] = await pool.query(
                    `
                    SELECT COUNT(*) AS total

                    FROM psf_records p

                    LEFT JOIN psf_type_of_concerns ct
                        ON ct.id = p.type_of_concern_id

                    WHERE ${commonWhere}
                    AND (${condition})
                    `,
                    commonParams
                );

                return [name, Number(rows[0].total)];
            }
        );

        const countResults = await Promise.all(countPromises);

        const sectionCounts = Object.fromEntries(countResults);

        // --------------------------------------------------
        // SELECTED SECTION RECORDS
        // --------------------------------------------------

        const conditions = [...commonConditions];
        const params = [...commonParams];

        if (selectedSection) {
            conditions.push(
                `(${sectionConditions[selectedSection]})`
            );
        }

        const whereClause = conditions.join(" AND ");

        // Count selected section.
        const [countRows] = await pool.query(
            `
            SELECT COUNT(*) AS total

            FROM psf_records p

            LEFT JOIN psf_type_of_concerns ct
                ON ct.id = p.type_of_concern_id

            WHERE ${whereClause}
            `,
            params
        );

        const totalRecords = Number(countRows[0].total);
        const totalPages = Math.ceil(totalRecords / limit);

        // Fetch records.
        const [records] = await pool.query(
            `
            SELECT
                p.*,

                b.branch_name,
                b.branch_short,

                ct.name AS concern_type_name,
                ct.section AS concern_section,

                CASE
                    WHEN (
                        LOWER(TRIM(COALESCE(p.complaint_status, ''))) = 'closed'
                        OR LOWER(TRIM(COALESCE(ct.section, ''))) = 'closed'
                    ) THEN 'Closed'

                    WHEN (
                        COALESCE(LOWER(TRIM(p.complaint_status)), '') <> 'closed'
                        AND (
                            p.first_call_date IS NULL
                            OR LOWER(TRIM(COALESCE(ct.section, ''))) = 'pending'
                        )
                    ) THEN 'Pending'

                    WHEN (
                        COALESCE(LOWER(TRIM(p.complaint_status)), '') IN ('', 'open')
                        AND LOWER(TRIM(COALESCE(ct.section, ''))) = 'open'
                    ) THEN 'Open'

                    ELSE 'Unclassified'
                END AS psf_section

            FROM psf_records p

            LEFT JOIN branch_master b
                ON b.id = p.branch_id

            LEFT JOIN psf_type_of_concerns ct
                ON ct.id = p.type_of_concern_id

            WHERE ${whereClause}

            ORDER BY p.created_at DESC, p.id DESC

            LIMIT ? OFFSET ?
            `,
            [...params, limit, offset]
        );

        return res.json({
            success: true,

            summary: {
                open: sectionCounts.Open,
                pending: sectionCounts.Pending,
                closed: sectionCounts.Closed,

                total:
                    sectionCounts.Open +
                    sectionCounts.Pending +
                    sectionCounts.Closed,
            },

            selectedSection,

            data: records,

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
        console.error("Get PSF records error:", error);

        return res.status(error.statusCode || 500).json({
            success: false,
            message: error.message || "Failed to fetch PSF records.",
        });
    }
};

// --------------------------------------------------
// GET SINGLE PSF RECORD
// GET /api/psf/records/:id
// --------------------------------------------------

const getPsfRecordDetails = async (req, res) => {
    try {
        const recordId = Number(req.params.id);

        if (!Number.isInteger(recordId) || recordId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid PSF record ID.",
            });
        }

        const params = [recordId];

        const branchCondition = getBranchCondition(
            req,
            null,
            params
        );

        const [rows] = await pool.query(
            `
            SELECT
                p.*,

                b.branch_name,
                b.branch_short,

                ct.name AS concern_type_name,
                ct.section AS concern_section

            FROM psf_records p

            LEFT JOIN branch_master b
                ON b.id = p.branch_id

            LEFT JOIN psf_type_of_concerns ct
                ON ct.id = p.type_of_concern_id

            WHERE p.id = ?
            ${branchCondition}

            LIMIT 1
            `,
            params
        );

        if (!rows.length) {
            return res.status(404).json({
                success: false,
                message: "PSF record not found.",
            });
        }

        return res.json({
            success: true,
            data: rows[0],
        });

    } catch (error) {
        console.error("Get PSF record details error:", error);

        return res.status(error.statusCode || 500).json({
            success: false,
            message: error.message || "Failed to fetch PSF record.",
        });
    }
};

// --------------------------------------------------
// GET CONCERN TYPES
// GET /api/psf/concern-types
// --------------------------------------------------

const getPsfConcernTypes = async (req, res) => {
    try {
        const section =
            typeof req.query.section === "string"
                ? req.query.section.trim()
                : "";

        const params = [];

        let whereClause = "WHERE is_active = 1";

        if (section) {
            const allowedSections = [
                "Open",
                "Closed",
                "Pending",
            ];

            if (!allowedSections.includes(section)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid concern section.",
                });
            }

            whereClause += " AND section = ?";
            params.push(section);
        }

        const [rows] = await pool.query(
            `
            SELECT
                id,
                name,
                section,
                is_active

            FROM psf_type_of_concerns

            ${whereClause}

            ORDER BY section, name
            `,
            params
        );

        return res.json({
            success: true,
            data: rows,
        });

    } catch (error) {
        console.error("Get PSF concern types error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch PSF concern types.",
        });
    }
};

// --------------------------------------------------
// UPDATE PSF RECORD
// PUT /api/psf/records/:id
// --------------------------------------------------

const updatePsfRecord = async (req, res) => {
    let connection;

    try {
        const recordId = Number(req.params.id);

        if (!Number.isInteger(recordId) || recordId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid PSF record ID.",
            });
        }

        // Only permitted editable fields.
        const fieldMap = {
            billDate: "bill_date",
            segment: "segment",

            customerName: "customer_name",
            userName: "user_name",
            registrationNumber: "registration_number",
            model: "model",

            firstCallDate: "first_call_date",
            secondFollowUpDate: "second_follow_up_date",
            thirdFollowUpDate: "third_follow_up_date",

            serviceType: "service_type",
            serviceAdvisorName: "service_advisor_name",
            revisit: "revisit",

            userMobile: "user_mobile",
            ownerMobile: "owner_mobile",
            whatsappBot: "whatsapp_bot",

            rating: "rating",
            serviceAdvisorBehaviour: "service_advisor_behaviour",
            advisorExplanation: "advisor_explanation",
            vehicleCleanliness: "vehicle_cleanliness",
            qualityOfWork: "quality_of_work",
            waitingAreaFacilities: "waiting_area_facilities",
            deliveryAtPromisedTime: "delivery_at_promised_time",
            voc: "voc",

            concernTypeId: "type_of_concern_id",
            complaintStatus: "complaint_status",
            crmCxmRemarks: "crm_cxm_remarks",
            messageToBeSent: "message_to_be_sent",
            pincode: "pincode",
        };

        const updates = [];
        const values = [];

        // Build update query.
        for (const [key, column] of Object.entries(fieldMap)) {
            if (Object.prototype.hasOwnProperty.call(req.body, key)) {
                updates.push(`${column} = ?`);

                values.push(
                    req.body[key] === "" ? null : req.body[key]
                );
            }
        }

        if (!updates.length) {
            return res.status(400).json({
                success: false,
                message: "No editable fields supplied.",
            });
        }

        // --------------------------------------------------
        // DATE VALIDATION
        // --------------------------------------------------

        const dateFields = [
            "billDate",
            "firstCallDate",
            "secondFollowUpDate",
            "thirdFollowUpDate",
        ];

        for (const field of dateFields) {
            if (
                Object.prototype.hasOwnProperty.call(req.body, field) &&
                !isValidDate(req.body[field])
            ) {
                return res.status(400).json({
                    success: false,
                    message: `Invalid date for ${field}. Use YYYY-MM-DD.`,
                });
            }
        }

        // --------------------------------------------------
        // MOBILE VALIDATION
        // --------------------------------------------------

        const mobileFields = [
            "userMobile",
            "ownerMobile",
        ];

        for (const field of mobileFields) {
            if (
                Object.prototype.hasOwnProperty.call(req.body, field) &&
                req.body[field] !== null &&
                req.body[field] !== ""
            ) {
                const mobile = String(req.body[field]).trim();

                if (!/^\d{10}$/.test(mobile)) {
                    return res.status(400).json({
                        success: false,
                        message: `${field} must contain exactly 10 digits.`,
                    });
                }
            }
        }

        // --------------------------------------------------
        // PINCODE VALIDATION
        // --------------------------------------------------

        if (
            Object.prototype.hasOwnProperty.call(req.body, "pincode") &&
            req.body.pincode !== null &&
            req.body.pincode !== ""
        ) {
            if (!/^\d{6}$/.test(String(req.body.pincode))) {
                return res.status(400).json({
                    success: false,
                    message: "Pincode must contain exactly 6 digits.",
                });
            }
        }

        // --------------------------------------------------
        // RATING VALIDATION
        // --------------------------------------------------

        if (
            Object.prototype.hasOwnProperty.call(req.body, "rating") &&
            req.body.rating !== null &&
            req.body.rating !== ""
        ) {
            const rating = Number(req.body.rating);

            if (!Number.isInteger(rating) || rating < 1 || rating > 10) {
                return res.status(400).json({
                    success: false,
                    message: "Rating must be between 1 and 10.",
                });
            }
        }

        // --------------------------------------------------
        // CONCERN TYPE VALIDATION
        // --------------------------------------------------

        if (
            Object.prototype.hasOwnProperty.call(req.body, "concernTypeId") &&
            req.body.concernTypeId !== null &&
            req.body.concernTypeId !== ""
        ) {
            const concernTypeId = Number(req.body.concernTypeId);

            if (!Number.isInteger(concernTypeId) || concernTypeId <= 0) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid concern type.",
                });
            }

            const [concerns] = await pool.query(
                `
                SELECT id
                FROM psf_type_of_concerns
                WHERE id = ? AND is_active = 1
                LIMIT 1
                `,
                [concernTypeId]
            );

            if (!concerns.length) {
                return res.status(400).json({
                    success: false,
                    message: "Selected concern type is not active or does not exist.",
                });
            }
        }

        // --------------------------------------------------
        // DATABASE TRANSACTION
        // --------------------------------------------------

        connection = await pool.getConnection();

        await connection.beginTransaction();

        // Branch access restriction.
        let branchSql = "";
        const branchParams = [];

        if (!req.psfIsAdmin) {
            const allowedBranchIds = (req.psfBranchIds || [])
                .map(Number)
                .filter(id => Number.isInteger(id) && id > 0);

            if (!allowedBranchIds.length) {
                const error = new Error(
                    "No branches assigned to this account."
                );

                error.statusCode = 403;
                throw error;
            }

            branchSql = `
                AND branch_id IN (
                    ${allowedBranchIds.map(() => "?").join(",")}
                )
            `;

            branchParams.push(...allowedBranchIds);
        }

        const [records] = await connection.query(
            `
            SELECT id
            FROM psf_records
            WHERE id = ?
            ${branchSql}
            LIMIT 1
            FOR UPDATE
            `,
            [recordId, ...branchParams]
        );

        if (!records.length) {
            await connection.rollback();

            return res.status(404).json({
                success: false,
                message: "PSF record not found or access denied.",
            });
        }

        // Update audit information.
        updates.push(
            "updated_by = ?",
            "updated_at = CURRENT_TIMESTAMP"
        );

        values.push(req.user.id);

        await connection.query(
            `
            UPDATE psf_records
            SET ${updates.join(", ")}
            WHERE id = ?
            `,
            [...values, recordId]
        );

        await connection.commit();

        return res.json({
            success: true,
            message: "PSF record updated successfully.",
            data: {
                id: recordId,
            },
        });

    } catch (error) {
        if (connection) {
            try {
                await connection.rollback();
            } catch (rollbackError) {
                console.error("PSF update rollback error:", rollbackError);
            }
        }

        console.error("Update PSF record error:", error);

        return res.status(error.statusCode || 500).json({
            success: false,
            message: error.message || "Failed to update PSF record.",
        });

    } finally {
        if (connection) connection.release();
    }
};

// --------------------------------------------------
// EXPORTS
// --------------------------------------------------

module.exports = {
    getPsfRecords,
    getPsfRecordDetails,
    getPsfConcernTypes,
    updatePsfRecord,
};
