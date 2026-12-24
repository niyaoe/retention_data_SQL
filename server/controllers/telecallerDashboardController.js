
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
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "")) return false;

    const [year, month, day] = value.split("-").map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));

    return (
        date.getUTCFullYear() === year &&
        date.getUTCMonth() === month - 1 &&
        date.getUTCDate() === day
    );
};

// --------------------------------------------------
// GET BRANCH-WISE TELECALLER DASHBOARD
// --------------------------------------------------

const getTelecallerDashboard = async (req, res) => {
    try {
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

        // ----------------------------------------------
        // BRANCH ACCESS
        // ----------------------------------------------

        let branchIds = [];

        if (isAdmin) {
            branchIds = parseIdList(req.query.branchIds);
        } else if (isManager) {
            const [assignedBranches] = await pool.query(
                `SELECT uba.branch_id
         FROM user_branch_access uba
         INNER JOIN branch_master b
           ON b.id = uba.branch_id
         WHERE uba.user_id = ?
           AND b.is_active = 1`,
                [loggedInUserId]
            );

            branchIds = assignedBranches.map((row) =>
                Number(row.branch_id)
            );

            if (!branchIds.length) {
                return res.status(403).json({
                    success: false,
                    message: "No active branches assigned to your account",
                });
            }
        } else {
            const assignedBranchId = Number(loggedInUser.branch_id);

            if (!assignedBranchId) {
                return res.status(403).json({
                    success: false,
                    message: "No branch assigned to your account",
                });
            }

            branchIds = [assignedBranchId];
        }

        // ----------------------------------------------
        // DATE FILTERS
        // ----------------------------------------------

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

        // ----------------------------------------------
        // HISTORY CONDITIONS
        // ----------------------------------------------

        const conditions = [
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

        const params = [];

        if (branchIds.length > 0) {
            conditions.push(
                `u.branch_id IN (${branchIds.map(() => "?").join(",")})`
            );
            params.push(...branchIds);
        }

        if (fromDate && toDate) {
            conditions.push(`
        h.new_contact_date >= ?
        AND h.new_contact_date < DATE_ADD(?, INTERVAL 1 DAY)
      `);

            params.push(fromDate, toDate);
        }

        // ----------------------------------------------
        // BRANCH / CALL TYPE / STATUS QUERY
        // ----------------------------------------------


        const detailSQL = `
  WITH ranked_history AS (
    SELECT
      h.id,
      h.case_id,
      h.call_type,
      h.new_status,
      h.new_substatus,
      h.new_contact_date,
      h.updated_by,

      ROW_NUMBER() OVER (
        PARTITION BY h.case_id, h.call_type
        ORDER BY h.updated_at DESC, h.id DESC
      ) AS rn

    FROM chassis_call_history h

    WHERE
      h.new_contact_date IS NOT NULL

      AND (
        JSON_CONTAINS(h.changed_fields, '"status"')
        OR JSON_CONTAINS(h.changed_fields, '"substatus"')
        OR JSON_CONTAINS(h.changed_fields, '"callStatus"')
        OR JSON_CONTAINS(h.changed_fields, '"contactDate"')
      )

      AND COALESCE(h.new_status, '') <> 'Call Not Connected'
  )

  SELECT
    rh.call_type,

    b.id AS branch_id,
    b.branch_name,
    b.branch_short,

    COALESCE(rh.new_status, 'No Status') AS new_status,
    COALESCE(rh.new_substatus, 'No Substatus') AS new_substatus,

    COUNT(DISTINCT rh.case_id) AS total_calls

  FROM ranked_history rh

  INNER JOIN users u
    ON u.id = CAST(rh.updated_by AS UNSIGNED)

  INNER JOIN branch_master b
    ON b.id = u.branch_id

  WHERE
    rh.rn = 1
    AND u.role IN ('user', 'admin')

    ${branchIds.length > 0
                ? `AND u.branch_id IN (${branchIds.map(() => "?").join(",")})`
                : ""}

    ${fromDate && toDate
                ? `AND rh.new_contact_date >= ?
         AND rh.new_contact_date < DATE_ADD(?, INTERVAL 1 DAY)`
                : ""}

  GROUP BY
    rh.call_type,
    b.id,
    b.branch_name,
    b.branch_short,
    rh.new_status,
    rh.new_substatus

  ORDER BY
    rh.call_type,
    total_calls DESC,
    b.branch_name ASC
`;

        const detailParams = [];

        if (branchIds.length > 0) {
            detailParams.push(...branchIds);
        }

        if (fromDate && toDate) {
            detailParams.push(fromDate, toDate);
        }


        // ----------------------------------------------
        // SUMMARY QUERY
        // ----------------------------------------------

        const summaryConditions = [...conditions];
        const summaryParams = [...params];

        const summarySQL = `
      SELECT
        COUNT(*) AS total_available_calls,

        COALESCE(
          SUM(
            h.new_contact_date >= CURDATE()
            AND h.new_contact_date < CURDATE() + INTERVAL 1 DAY
          ),
          0
        ) AS today_calls,

        COALESCE(
          SUM(
            h.new_contact_date >= DATE_FORMAT(CURDATE(), '%Y-%m-01')
            AND h.new_contact_date < CURDATE() + INTERVAL 1 DAY
          ),
          0
        ) AS this_month_calls

      FROM chassis_call_history h

      INNER JOIN users u
        ON u.id = CAST(h.updated_by AS UNSIGNED)

      INNER JOIN branch_master b
        ON b.id = u.branch_id

      WHERE ${summaryConditions.join("\nAND ")}
    `;

        // ----------------------------------------------
        // BRANCH FILTER OPTIONS
        // ----------------------------------------------

        let branchesSQL = `
      SELECT id, branch_name, branch_short
      FROM branch_master
      WHERE is_active = 1
    `;

        const branchesParams = [];

        if (!isAdmin) {
            branchesSQL += ` AND id IN (${branchIds.map(() => "?").join(",")})`;
            branchesParams.push(...branchIds);
        }

        branchesSQL += " ORDER BY branch_name ASC";

        // ----------------------------------------------
        // EXECUTE
        // ----------------------------------------------

        const [
            [detailRows],
            [summaryRows],
            [branches],
        ] = await Promise.all([
            pool.query(detailSQL, detailParams),
            pool.query(summarySQL, summaryParams),
            pool.query(branchesSQL, branchesParams),
        ]);

        // ----------------------------------------------
        // BUILD STATUS BREAKDOWN
        // ----------------------------------------------

        const statusBreakdown = detailRows.map((row) => ({
            callType: row.call_type,

            branchId: Number(row.branch_id),
            branchName: row.branch_name,
            branchShort: row.branch_short,

            status: row.new_status || "No Status",
            substatus: row.new_substatus || "No Substatus",

            totalCalls: Number(row.total_calls),
        }));

        const summary = summaryRows[0] || {};

        return res.json({
            success: true,

            summary: {
                todayCalls: Number(summary.today_calls || 0),
                thisMonthCalls: Number(summary.this_month_calls || 0),
                totalAvailableCalls: Number(
                    summary.total_available_calls || 0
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
