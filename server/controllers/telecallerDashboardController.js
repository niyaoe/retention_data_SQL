
const { pool } = require("../config/db");

// --------------------------------------------------
// HELPERS
// --------------------------------------------------

const parseIdList = (value) => {
    if (!value) return [];

    const values = Array.isArray(value)
        ? value.flatMap((item) => String(item).split(","))
        : String(value).split(",");

    const ids = values.map((value) => {
        const id = Number(value.trim());

        if (!Number.isInteger(id) || id <= 0) {
            throw new Error("Invalid branch ID");
        }

        return id;
    });

    return [...new Set(ids)];
};

const isValidDate = (value) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "")) {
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

// --------------------------------------------------
// GET BRANCH-WISE DASHBOARD
// --------------------------------------------------

const getTelecallerDashboard = async (req, res) => {
    try {
        // ------------------------------------------
        // AUTHENTICATED USER
        // ------------------------------------------


        const loggedInUserId = Number(
            req.user?.id ?? req.user?.userId
        );

        if (!Number.isInteger(loggedInUserId) || loggedInUserId <= 0) {
            return res.status(401).json({
                success: false,
                message: "Authentication required",
            });
        }

        const [userRows] = await pool.query(
            `SELECT id, role, branch_id
             FROM users
             WHERE id = ? AND is_active = 1
             LIMIT 1`,
            [loggedInUserId]
        );

        if (!userRows.length) {
            return res.status(401).json({
                success: false,
                message: "User not found or inactive",
            });
        }

        const loggedInUser = userRows[0];

        const isAdmin = loggedInUser.role === "admin";
        const isManager = loggedInUser.role === "manager";

        // ------------------------------------------
        // BRANCH ACCESS
        // ------------------------------------------

        let branchIds = [];

        if (isAdmin) {
            // Admin can select any branch.
            branchIds = parseIdList(req.query.branchIds);

        } else if (isManager) {
            // Manager can access only assigned branches.
            const [assignedBranches] = await pool.query(
                `SELECT uba.branch_id
                 FROM user_branch_access uba
                 INNER JOIN branch_master b
                    ON b.id = uba.branch_id
                 WHERE uba.user_id = ?
                   AND b.is_active = 1`,
                [loggedInUserId]
            );

            branchIds = assignedBranches.map(
                row => Number(row.branch_id)
            );

            if (!branchIds.length) {
                return res.status(403).json({
                    success: false,
                    message: "No active branches assigned to your account",
                });
            }

            // Ignore branchIds supplied by the manager.

        } else {
            // Normal user can access only their own branch.
            const assignedBranchId = Number(loggedInUser.branch_id);

            if (!assignedBranchId) {
                return res.status(403).json({
                    success: false,
                    message: "No branch assigned to your account",
                });
            }

            branchIds = [assignedBranchId];
        }

        // ------------------------------------------
        // DATE FILTERS
        // ------------------------------------------

        const fromDate = req.query.fromDate || null;
        const toDate = req.query.toDate || null;

        if ((fromDate && !toDate) || (!fromDate && toDate)) {
            return res.status(400).json({
                success: false,
                message: "Both fromDate and toDate are required",
            });
        }

        if (
            fromDate &&
            (!isValidDate(fromDate) || !isValidDate(toDate))
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid date range",
            });
        }

        if (fromDate && fromDate > toDate) {
            return res.status(400).json({
                success: false,
                message: "fromDate cannot be after toDate",
            });
        }

        // ------------------------------------------
        // SUMMARY QUERY
        // ------------------------------------------


        const summaryConditions = [
            "u.role IN ('user', 'admin')",
            "h.new_contact_date IS NOT NULL",
            `(
        JSON_CONTAINS(h.changed_fields, '"status"')
        OR JSON_CONTAINS(h.changed_fields, '"substatus"')
        OR JSON_CONTAINS(h.changed_fields, '"callStatus"')
        OR JSON_CONTAINS(h.changed_fields, '"contactDate"')
    )`,
            "COALESCE(h.new_status, '') <> 'Call Not Connected'",
        ];

        const summaryParams = [];

        if (branchIds.length > 0) {
            summaryConditions.push(
                `u.branch_id IN (${branchIds.map(() => "?").join(",")})`
            );
            summaryParams.push(...branchIds);
        }


        let selectedPeriodExpression = "COUNT(*)";
        const periodParams = [];

        if (fromDate && toDate) {
            selectedPeriodExpression = `
                SUM(
                    h.new_contact_date >= ?
                    AND h.new_contact_date < DATE_ADD(?, INTERVAL 1 DAY)
                )
            `;

            periodParams.push(fromDate, toDate);
        }

        const summarySQL = `
            SELECT
                COUNT(*) AS total_available_calls,

                COALESCE(
                    SUM(h.new_contact_date >= CURDATE()
                        AND h.new_contact_date < CURDATE() + INTERVAL 1 DAY),
                    0
                ) AS today_calls,

                COALESCE(
                    SUM(
                        h.new_contact_date >= DATE_FORMAT(
                            CURDATE(), '%Y-%m-01'
                        )
                        AND h.new_contact_date < CURDATE() + INTERVAL 1 DAY
                    ),
                    0
                ) AS this_month_calls,

                COALESCE(
                    ${selectedPeriodExpression},
                    0
                ) AS selected_period_calls

            FROM chassis_call_history h

            INNER JOIN users u
                ON u.id = CAST(h.updated_by AS UNSIGNED)

            WHERE ${summaryConditions.join("\nAND ")}
        `;

        // ------------------------------------------
        // CURRENT CASE FILTERS
        // ------------------------------------------


        const detailConditions = [
            "u.role IN ('user', 'admin')",
            "COALESCE(s.status_name, '') <> 'Call Not Connected'",
        ];

        const detailParams = [];

        if (branchIds.length > 0) {
            detailConditions.push(
                `b.id IN (${branchIds.map(() => "?").join(",")})`
            );
            detailParams.push(...branchIds);
        }


        if (fromDate && toDate) {
            detailConditions.push(`
                cc.contact_date >= ?
                AND cc.contact_date < DATE_ADD(?, INTERVAL 1 DAY)
            `);

            detailParams.push(fromDate, toDate);
        }

        const detailWhere = detailConditions.join("\nAND ");

        // ------------------------------------------
        // BRANCH / STATUS / SUBSTATUS QUERY
        // ------------------------------------------

        const detailSQL = `
            SELECT
                b.id AS branch_id,
                b.branch_name,
                b.branch_short,

                COALESCE(s.status_name, 'No Status') AS new_status,
                COALESCE(ss.substatus_name, 'No Substatus') AS new_substatus,

                COUNT(DISTINCT cc.id) AS total_calls

            FROM chassis_call_cases cc

            INNER JOIN (
                SELECT DISTINCT
                    case_id,
                    user_id
                FROM chassis_call_case_users
            ) cu
                ON cu.case_id = cc.id

            INNER JOIN users u
                ON u.id = cu.user_id

            INNER JOIN branch_master b
                ON b.id = u.branch_id

            LEFT JOIN call_case_statuses s
                ON s.id = cc.status_id

            LEFT JOIN call_case_substatuses ss
                ON ss.id = cc.substatus_id

            WHERE ${detailWhere}

            GROUP BY
                b.id,
                b.branch_name,
                b.branch_short,
                s.status_name,
                ss.substatus_name

            ORDER BY
                total_calls DESC,
                b.branch_name ASC
        `;

        // ------------------------------------------
        // BRANCH FILTER OPTIONS
        // ------------------------------------------

        let branchesSQL = `
            SELECT
                id,
                branch_name,
                branch_short
            FROM branch_master
            WHERE is_active = 1
        `;

        const branchesParams = [];

        if (!isAdmin) {
            branchesSQL += ` AND id IN (${branchIds.map(() => "?").join(",")})`;
            branchesParams.push(...branchIds);
        }

        branchesSQL += " ORDER BY branch_name ASC";

        // ------------------------------------------
        // EXECUTE QUERIES
        // ------------------------------------------

        const [
            [summaryRows],
            [detailRows],
            [branches],
        ] = await Promise.all([
            pool.query(
                summarySQL,
                [...periodParams, ...summaryParams]
            ),
            pool.query(detailSQL, detailParams),
            pool.query(branchesSQL, branchesParams),
        ]);

        // ------------------------------------------
        // BUILD STATUS BREAKDOWN
        // ------------------------------------------

        const statusBreakdown = detailRows.map((row) => ({
            branchId: Number(row.branch_id),
            branchName: row.branch_name,
            branchShort: row.branch_short,

            status: row.new_status || "No Status",
            substatus: row.new_substatus || "No Substatus",

            totalCalls: Number(row.total_calls),
        }));

        const summary = summaryRows[0] || {};

        // ------------------------------------------
        // RESPONSE
        // ------------------------------------------

        return res.json({
            success: true,

            summary: {
                todayCalls: Number(summary.today_calls || 0),
                thisMonthCalls: Number(summary.this_month_calls || 0),
                selectedPeriodCalls: Number(
                    summary.selected_period_calls || 0
                ),
            },

            statusBreakdown,

            filters: {
                branches: branches.map((branch) => ({
                    id: Number(branch.id),
                    branch_name: branch.branch_name,
                    branch_short: branch.branch_short,
                })),

                selected: {
                    fromDate,
                    toDate,
                    branchIds,
                },
            },
        });

    } catch (error) {
        if (error.message === "Invalid branch ID") {
            return res.status(400).json({
                success: false,
                message: error.message,
            });
        }

        console.error("Telecaller dashboard error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to load telecaller dashboard",
        });
    }
};

module.exports = {
    getTelecallerDashboard,
};
