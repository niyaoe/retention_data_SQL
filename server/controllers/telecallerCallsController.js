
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

// Get active branches assigned to a manager
const getManagerBranchIds = async (managerId) => {
    const [rows] = await pool.query(
        `
        SELECT DISTINCT uba.branch_id
        FROM user_branch_access uba
        INNER JOIN branch_master b
            ON b.id = uba.branch_id
        WHERE uba.user_id = ?
          AND b.is_active = 1
        `,
        [managerId]
    );

    return rows.map((row) => Number(row.branch_id));
};


const getTelecallerCallsSummary = async (req, res) => {
    try {
        const loggedInUserId = Number(
            req.user?.id ?? req.user?.userId
        );

        const role = String(req.user?.role || "").toLowerCase();

        if (
            !Number.isInteger(loggedInUserId) ||
            loggedInUserId <= 0
        ) {
            return res.status(401).json({
                success: false,
                message: "Authentication required",
            });
        }

        const isAdmin = role === "admin";
        const isManager = role === "manager";

        // Validate date range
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

        // Determine accessible branches
        let branchIds = [];

        if (isAdmin && req.query.branchIds) {
            branchIds = [
                ...new Set(
                    String(req.query.branchIds)
                        .split(",")
                        .map((id) => Number(id.trim()))
                ),
            ];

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

            // Ensure selected branches are active and valid.
            if (branchIds.length) {
                const placeholders = branchIds.map(() => "?").join(",");

                const [validBranches] = await pool.query(
                    `
                    SELECT id
                    FROM branch_master
                    WHERE is_active = 1
                      AND id IN (${placeholders})
                    `,
                    branchIds
                );

                if (validBranches.length !== branchIds.length) {
                    return res.status(400).json({
                        success: false,
                        message: "One or more selected branches are invalid",
                    });
                }
            }
        } else if (isManager) {
            // Managers can access only their assigned branches.
            // Ignore any branchIds supplied by the frontend.
            branchIds = await getManagerBranchIds(loggedInUserId);
        }

        let selectedUserId = null;
        let userOptions = [];

        if (isManager) {
            if (req.query.userId) {
                selectedUserId = Number(req.query.userId);

                if (
                    !Number.isInteger(selectedUserId) ||
                    selectedUserId <= 0
                ) {
                    return res.status(400).json({
                        success: false,
                        message: "Invalid telecaller ID",
                    });
                }
            }

            if (branchIds.length) {
                const placeholders = branchIds.map(() => "?").join(",");

                const [users] = await pool.query(
                    `
            SELECT
                u.id,
                u.full_name,
                u.username,
                u.branch_id,
                b.branch_name,
                b.branch_short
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

                userOptions = users.map((user) => ({
                    id: Number(user.id),
                    fullName: user.full_name || user.username,
                    username: user.username,
                    branchId: Number(user.branch_id),
                    branchName: user.branch_name,
                    branchShort: user.branch_short,
                }));

                if (
                    selectedUserId !== null &&
                    !userOptions.some((user) => user.id === selectedUserId)
                ) {
                    return res.status(403).json({
                        success: false,
                        message: "You cannot access this telecaller",
                    });
                }
            } else if (selectedUserId !== null) {
                return res.status(403).json({
                    success: false,
                    message: "You have no assigned branches",
                });
            }
        }

        // Build access conditions
        const conditions = ["u.role = 'user'"];
        const queryParams = [];

        if (!isAdmin && !isManager) {
            // Normal user: only their own performance.
            conditions.push("u.id = ?");
            queryParams.push(loggedInUserId);
        }

        if (isManager) {
            // Manager: only active telecallers.
            conditions.push("u.is_active = 1");

            if (branchIds.length) {
                const placeholders = branchIds.map(() => "?").join(",");

                conditions.push(
                    `u.branch_id IN (${placeholders})`
                );

                queryParams.push(...branchIds);
            } else {
                // No assigned branches: return no telecallers.
                conditions.push("1 = 0");
            }

            // ADD THIS
            if (selectedUserId !== null) {
                conditions.push("u.id = ?");
                queryParams.push(selectedUserId);
            }
        }

        if (isAdmin && branchIds.length) {
            const placeholders = branchIds.map(() => "?").join(",");

            conditions.push(
                `u.branch_id IN (${placeholders})`
            );

            queryParams.push(...branchIds);
        }




        const sql = `
    SELECT
        u.id AS user_id,
        u.full_name AS telecaller,
        u.username,
        u.branch_id,
        b.branch_name,
        b.branch_short,

        /* First-ever qualifying connected call */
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
                           AND old_h.call_type IN ('SERVICE', 'WELCOME', 'SA')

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

        /* Total connected calls */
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
        ) AS selected_total_calls,

        /* Connected Service Calls */
        COALESCE(
            SUM(
                CASE
                    WHEN h.updated_at >= ?
                     AND h.updated_at < DATE_ADD(?, INTERVAL 1 DAY)
                     AND h.call_type = 'SERVICE'
                    THEN 1
                    ELSE 0
                END
            ),
            0
        ) AS service_calls,

        /* Connected Welcome Calls */
        COALESCE(
            SUM(
                CASE
                    WHEN h.updated_at >= ?
                     AND h.updated_at < DATE_ADD(?, INTERVAL 1 DAY)
                     AND h.call_type = 'WELCOME'
                    THEN 1
                    ELSE 0
                END
            ),
            0
        ) AS welcome_calls,

        /* Connected SA Calls */
        COALESCE(
            SUM(
                CASE
                    WHEN h.updated_at >= ?
                     AND h.updated_at < DATE_ADD(?, INTERVAL 1 DAY)
                     AND h.call_type = 'SA'
                    THEN 1
                    ELSE 0
                END
            ),
            0
        ) AS sa_calls

    FROM users u

    LEFT JOIN branch_master b
        ON b.id = u.branch_id

    /* Only qualifying connected calls from the three categories */
    LEFT JOIN chassis_call_history h
        ON u.id = CAST(h.updated_by AS UNSIGNED)

        AND h.call_type IN ('SERVICE', 'WELCOME', 'SA')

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
        selected_total_calls DESC,
        u.full_name ASC
`;



        // Date placeholders occur in SELECT before WHERE placeholders.

        const sqlParams = [
            fromDate,
            toDate,

            fromDate,
            toDate,

            fromDate,
            toDate,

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

            branchId: row.branch_id
                ? Number(row.branch_id)
                : null,

            branchName: row.branch_name || "-",
            branchShort: row.branch_short || "-",

            selectedFreshCalls:
                Number(row.selected_fresh_calls) || 0,

            selectedTotalCalls:
                Number(row.selected_total_calls) || 0,



            serviceCalls: Number(row.service_calls) || 0,
            welcomeCalls: Number(row.welcome_calls) || 0,
            saCalls: Number(row.sa_calls) || 0,
        }));

        // Calculate grand totals
        const totals = telecallers.reduce(
            (acc, user) => {
                acc.selectedFreshCalls += user.selectedFreshCalls;
                acc.selectedTotalCalls += user.selectedTotalCalls;

                acc.serviceCalls += user.serviceCalls;
                acc.welcomeCalls += user.welcomeCalls;
                acc.saCalls += user.saCalls;

                return acc;
            },
            {
                selectedFreshCalls: 0,
                selectedTotalCalls: 0,
                serviceCalls: 0,
                welcomeCalls: 0,
                saCalls: 0,
            }
        );

        // Only admins receive branch dropdown data.
        let branches = [];

        if (isAdmin) {
            const [branchRows] = await pool.query(
                `
                SELECT
                    id,
                    branch_name,
                    branch_short
                FROM branch_master
                WHERE is_active = 1
                ORDER BY branch_name ASC
                `
            );

            branches = branchRows.map((branch) => ({
                id: Number(branch.id),
                branchName: branch.branch_name,
                branchShort: branch.branch_short,
            }));
        }

        return res.json({
            success: true,
            branches,
            users: userOptions,
            telecallers,
            totals,
            filters: {
                fromDate,
                toDate,
                branchIds,
                selectedUserId,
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
