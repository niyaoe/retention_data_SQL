
const { pool } = require("../config/db");

const getDashboardBranchScope = (req, alias = "p") => {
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

const getPsfDashboard = async (req, res) => {
    try {
        const branch = getDashboardBranchScope(req, "p");

        // User follow-ups are restricted to the employee who owns them.
        const followupOwnerSql =
            req.user.role === "user"
                ? " AND h.followup_assigned_to = ?"
                : "";

        const followupOwnerParams =
            req.user.role === "user" ? [req.user.id] : [];

        // Summary of PSF records and concern sections.
        const [summaryRows] = await pool.query(
            `
        SELECT
          COUNT(DISTINCT p.id) AS total_records,

          COUNT(DISTINCT CASE
            WHEN ct.section = 'Open' THEN p.id
          END) AS open_concerns,

          COUNT(DISTINCT CASE
            WHEN ct.section = 'Pending' THEN p.id
          END) AS pending_concerns,

          COUNT(DISTINCT CASE
            WHEN ct.section = 'Closed' THEN p.id
          END) AS closed_concerns

        FROM psf_records p
        LEFT JOIN psf_type_of_concerns ct
          ON ct.id = p.type_of_concern_id
        WHERE 1 = 1
        ${branch.sql}
      `,
            branch.params
        );

        // Today's and overdue pending follow-ups.
        const [followupRows] = await pool.query(
            `
        SELECT
          COUNT(*) AS total_pending_followups,

          SUM(
            CASE
              WHEN h.followup_date = CURDATE() THEN 1
              ELSE 0
            END
          ) AS today_followups,

          SUM(
            CASE
              WHEN h.followup_date < CURDATE() THEN 1
              ELSE 0
            END
          ) AS overdue_followups

        FROM psf_call_history h
        INNER JOIN psf_records p
          ON p.id = h.psf_record_id
        WHERE h.followup_status = 'Pending'
          AND h.followup_date IS NOT NULL
          ${branch.sql}
          ${followupOwnerSql}
      `,
            [...branch.params, ...followupOwnerParams]
        );

        // Follow-ups completed this calendar month.
        const [completedRows] = await pool.query(
            `
        SELECT COUNT(*) AS completed_followups_this_month
        FROM psf_call_history h
        INNER JOIN psf_records p
          ON p.id = h.psf_record_id
        WHERE h.followup_status = 'Completed'
          AND h.completed_at >= DATE_FORMAT(CURDATE(), '%Y-%m-01')
          AND h.completed_at < DATE_ADD(
            DATE_FORMAT(CURDATE(), '%Y-%m-01'),
            INTERVAL 1 MONTH
          )
          ${branch.sql}
          ${req.user.role === "user" ? " AND h.completed_by = ?" : ""}
      `,
            [
                ...branch.params,
                ...(req.user.role === "user" ? [req.user.id] : []),
            ]
        );

        // Employee-wise call interactions for the current month.
        const employeeUserCondition =
            req.user.role === "user" ? " AND h.handled_by = ?" : "";

        const employeeUserParams =
            req.user.role === "user" ? [req.user.id] : [];

        const [interactionRows] = await pool.query(
            `
        SELECT
          h.handled_by AS user_id,
          u.full_name,
          COUNT(*) AS total_calls

        FROM psf_call_history h
        INNER JOIN psf_records p
          ON p.id = h.psf_record_id
        LEFT JOIN users u
          ON u.id = h.handled_by

        WHERE h.handled_by IS NOT NULL
          AND h.created_at >= DATE_FORMAT(CURDATE(), '%Y-%m-01')
          AND h.created_at < DATE_ADD(
            DATE_FORMAT(CURDATE(), '%Y-%m-01'),
            INTERVAL 1 MONTH
          )
          ${branch.sql}
          ${employeeUserCondition}

        GROUP BY h.handled_by, u.full_name
        ORDER BY total_calls DESC
      `,
            [...branch.params, ...employeeUserParams]
        );

        // Employee-wise completed follow-ups for the current month.
        const [completionRows] = await pool.query(
            `
        SELECT
          h.completed_by AS user_id,
          COUNT(*) AS completed_followups

        FROM psf_call_history h
        INNER JOIN psf_records p
          ON p.id = h.psf_record_id

        WHERE h.completed_by IS NOT NULL
          AND h.completed_at >= DATE_FORMAT(CURDATE(), '%Y-%m-01')
          AND h.completed_at < DATE_ADD(
            DATE_FORMAT(CURDATE(), '%Y-%m-01'),
            INTERVAL 1 MONTH
          )
          ${branch.sql}
          ${req.user.role === "user" ? " AND h.completed_by = ?" : ""}

        GROUP BY h.completed_by
      `,
            [
                ...branch.params,
                ...(req.user.role === "user" ? [req.user.id] : []),
            ]
        );

        const completionMap = new Map(
            completionRows.map(row => [
                Number(row.user_id),
                Number(row.completed_followups),
            ])
        );

        const employeePerformance = interactionRows.map(row => ({
            userId: Number(row.user_id),
            employeeName: row.full_name || "Unknown",
            totalCalls: Number(row.total_calls),
            completedFollowups:
                completionMap.get(Number(row.user_id)) || 0,
        }));

        const summary = summaryRows[0];
        const followups = followupRows[0];

        res.json({
            success: true,
            data: {
                summary: {
                    totalRecords: Number(summary.total_records),
                    openConcerns: Number(summary.open_concerns),
                    pendingConcerns: Number(summary.pending_concerns),
                    closedConcerns: Number(summary.closed_concerns),
                },

                followUps: {
                    totalPending: Number(followups.total_pending_followups || 0),
                    today: Number(followups.today_followups || 0),
                    overdue: Number(followups.overdue_followups || 0),
                    completedThisMonth: Number(
                        completedRows[0]?.completed_followups_this_month || 0
                    ),
                },

                employeePerformance,
            },
        });
    } catch (error) {
        console.error("PSF dashboard error:", error);

        res.status(error.statusCode || 500).json({
            success: false,
            message: error.message || "Failed to load PSF dashboard.",
        });
    }
};

module.exports = {
    getPsfDashboard,
};
