
const { pool } = require("../config/db");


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

const getTelecallerCallsSummary = async (req, res) => {
    try {
        // Logged-in user details from authentication middleware
        const loggedInUserId = Number(req.user?.id ?? req.user?.userId);
        const role = String(req.user?.role || "").toLowerCase();

        if (!loggedInUserId || !Number.isInteger(loggedInUserId)) {
            return res.status(401).json({
                success: false,
                message: "Authentication required",
            });
        }

        const isAdmin = role === "admin";

        // Only admins can apply branch filters
        const branchIds = isAdmin && req.query.branchIds
            ? [...new Set(
                String(req.query.branchIds)
                    .split(",")
                    .map((id) => Number(id.trim()))
            )]
            : [];

        if (
            branchIds.some(
                (id) => !Number.isInteger(id) || id <= 0
            )
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid branch ID",
            });
        }

        // Build access conditions
        const conditions = ["u.role = 'user'"];
        const queryParams = [];

        if (!isAdmin) {
            // Normal users can see only their own counts
            conditions.push("u.id = ?");
            queryParams.push(loggedInUserId);
        }

        if (branchIds.length) {
            conditions.push(
                `u.branch_id IN (${branchIds.map(() => "?").join(",")})`
            );
            queryParams.push(...branchIds);
        }

        const fromDate = req.query.fromDate;
        const toDate = req.query.toDate;

        if (!fromDate || !toDate) {
            return res.status(400).json({
                success: false,
                message: "Both fromDate and toDate are required",
            });
        }

        if (!isValidDate(fromDate) || !isValidDate(toDate)) {
            return res.status(400).json({
                success: false,
                message: "Invalid date range",
            });
        }

        if (fromDate > toDate) {
            return res.status(400).json({
                success: false,
                message: "From date cannot be after to date",
            });
        }




        const sql = `
    SELECT
        u.id AS user_id,
        u.full_name AS telecaller,
        u.username,

        u.branch_id,
        b.branch_name,
        b.branch_short,

        COUNT(h.id) AS total_calls,

        /* First-ever qualifying call for this telecaller/chassis */
        COALESCE(
            SUM(
                CASE
                    WHEN h.updated_at >= ?
                     AND h.updated_at < DATE_ADD(?, INTERVAL 1 DAY)

                     AND NOT EXISTS (
                         SELECT 1
                         FROM chassis_call_history old_h
                         WHERE old_h.case_id = h.case_id
                           AND CAST(old_h.updated_by AS UNSIGNED) = u.id
                           AND (
                               old_h.updated_at < h.updated_at
                               OR (
                                   old_h.updated_at = h.updated_at
                                   AND old_h.id < h.id
                               )
                           )
                           AND old_h.new_contact_date IS NOT NULL
                           AND (
                               JSON_CONTAINS(old_h.changed_fields, '"status"')
                               OR JSON_CONTAINS(old_h.changed_fields, '"substatus"')
                               OR JSON_CONTAINS(old_h.changed_fields, '"callStatus"')
                               OR JSON_CONTAINS(old_h.changed_fields, '"contactDate"')
                           )
                           AND COALESCE(old_h.new_status, '') <> 'Call Not Connected'
                     )

                    THEN 1
                    ELSE 0
                END
            ),
            0
        ) AS selected_fresh_calls,

        /* All qualifying activities during selected period */
        COALESCE(
            SUM(
                CASE
                    WHEN h.updated_at >= ?
                     AND h.updated_at < DATE_ADD(?, INTERVAL 1 DAY)
                    THEN 1
                    ELSE 0
                END
            ),
            0
        ) AS selected_total_calls

    FROM users u

    LEFT JOIN branch_master b
        ON b.id = u.branch_id

    LEFT JOIN chassis_call_history h
        ON u.id = CAST(h.updated_by AS UNSIGNED)

        AND h.new_contact_date IS NOT NULL

        AND (
            JSON_CONTAINS(h.changed_fields, '"status"')
            OR JSON_CONTAINS(h.changed_fields, '"substatus"')
            OR JSON_CONTAINS(h.changed_fields, '"callStatus"')
            OR JSON_CONTAINS(h.changed_fields, '"contactDate"')
        )

        AND COALESCE(h.new_status, '') <> 'Call Not Connected'

    WHERE ${conditions.join(" AND ")}

    GROUP BY
        u.id,
        u.full_name,
        u.username,
        u.branch_id,
        b.branch_name,
        b.branch_short

    ORDER BY
        total_calls DESC,
        u.full_name ASC
`;

        const sqlParams = [
            fromDate,
            toDate,
            fromDate,
            toDate,
            ...queryParams,
        ];


        const [rows] = await pool.query(sql, sqlParams);

        const telecallers = rows.map((row) => ({
            userId: Number(row.user_id),
            telecaller: row.telecaller || row.username,
            username: row.username,

            branchId: row.branch_id ? Number(row.branch_id) : null,
            branchName: row.branch_name || "-",
            branchShort: row.branch_short || "-",

            selectedFreshCalls: Number(row.selected_fresh_calls) || 0,
            selectedTotalCalls: Number(row.selected_total_calls) || 0,
            totalCalls: Number(row.total_calls) || 0,
        }));

        // Grand totals (for normal users, these are their own totals)
        const totals = telecallers.reduce(
            (acc, user) => {
                acc.selectedFreshCalls += user.selectedFreshCalls;
                acc.selectedTotalCalls += user.selectedTotalCalls;
                acc.totalCalls += user.totalCalls;

                return acc;
            },
            {
                selectedFreshCalls: 0,
                selectedTotalCalls: 0,
                totalCalls: 0,
            }
        );
        // Only admins need the branch dropdown data
        let branches = [];

        if (isAdmin) {
            const [branchRows] = await pool.query(`
                SELECT
                    id,
                    branch_name,
                    branch_short
                FROM branch_master
                WHERE is_active = 1
                ORDER BY branch_name ASC
            `);

            branches = branchRows.map((branch) => ({
                id: Number(branch.id),
                branchName: branch.branch_name,
                branchShort: branch.branch_short,
            }));
        }

        return res.json({
            success: true,
            branches,
            telecallers,
            totals,
            filters: {
                fromDate,
                toDate,
                branchIds,
            },
        });

    } catch (error) {
        console.error("Telecaller calls summary error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to load telecaller calls summary",
        });
    }
};

module.exports = {
    getTelecallerCallsSummary,
};
