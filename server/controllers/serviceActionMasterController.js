
const { pool } = require("../config/db");

// GET SERVICE ACTION MASTER
// One row per unique chassis, with all its complaint pairs.
const getServiceActionMaster = async (req, res) => {
  try {
    const page = Math.max(
      1,
      Number.parseInt(req.query.page, 10) || 1
    );

    const limit = Math.min(
      100,
      Math.max(1, Number.parseInt(req.query.limit, 10) || 25)
    );

    const offset = (page - 1) * limit;

    const search = String(req.query.search || "").trim();
    const complaintCode = String(
      req.query.complaintCode || ""
    ).trim();

    const complaintDescription = String(
      req.query.complaintDescription || ""
    ).trim();

    const conditions = [
      "sa.chassis IS NOT NULL",
      "sa.chassis <> ''",
    ];

    const params = [];

    // Global search across chassis and other fields.
    if (search) {
      const value = `%${search}%`;

      conditions.push(`
        (
          sa.chassis LIKE ?
          OR sa.location_name LIKE ?
          OR sa.model_name LIKE ?
          OR sa.segment LIKE ?
          OR EXISTS (
            SELECT 1
            FROM service_action gs
            WHERE gs.chassis = sa.chassis
              AND (
                gs.complaint_code LIKE ?
                OR gs.complaint_description LIKE ?
              )
          )
        )
      `);

      params.push(
        value,
        value,
        value,
        value,
        value,
        value
      );
    }

    // Complaint code and description filters.
    // Both conditions apply to the same complaint pair.
    if (complaintCode || complaintDescription) {
      const complaintConditions = [
        "cf.chassis = sa.chassis",
      ];

      if (complaintCode) {
        complaintConditions.push(
          "cf.complaint_code LIKE ?"
        );

        params.push(`%${complaintCode}%`);
      }

      if (complaintDescription) {
        complaintConditions.push(
          "cf.complaint_description LIKE ?"
        );

        params.push(`%${complaintDescription}%`);
      }

      conditions.push(`
        EXISTS (
          SELECT 1
          FROM service_action cf
          WHERE ${complaintConditions.join(" AND ")}
        )
      `);
    }

    const whereSQL = `WHERE ${conditions.join(" AND ")}`;

    // Count matching unique chassis.
    const [countRows] = await pool.query(
      `
        SELECT COUNT(DISTINCT sa.chassis) AS total
        FROM service_action sa
        ${whereSQL}
      `,
      params
    );

    // Fetch only the requested chassis page.
    const [masterRows] = await pool.query(
      `
        SELECT
          sa.chassis,
          MAX(sa.location_name) AS location_name,
          MAX(sa.model_name) AS model_name,
          MAX(sa.segment) AS segment,
          MAX(sa.release_date) AS release_date
        FROM service_action sa
        ${whereSQL}
        GROUP BY sa.chassis
        ORDER BY
          MAX(sa.release_date) DESC,
          sa.chassis ASC
        LIMIT ? OFFSET ?
      `,
      [...params, limit, offset]
    );

    const chassisNumbers = masterRows
      .map((row) => row.chassis)
      .filter(Boolean);

    let complaintsByChassis = {};

    // Fetch complete complaint pairs for current page only.
    if (chassisNumbers.length > 0) {
      const [complaintRows] = await pool.query(
        `
          SELECT DISTINCT
            chassis,
            complaint_code,
            complaint_description
          FROM service_action
          WHERE chassis IN (?)
          ORDER BY
            chassis ASC,
            complaint_code ASC,
            complaint_description ASC
        `,
        [chassisNumbers]
      );

      complaintsByChassis = complaintRows.reduce(
        (result, row) => {
          const key = String(row.chassis);

          if (!result[key]) {
            result[key] = [];
          }

          result[key].push({
            complaintCode: row.complaint_code,
            complaintDescription: row.complaint_description,
          });

          return result;
        },
        {}
      );
    }

    const records = masterRows.map((row) => ({
      ...row,
      complaints:
        complaintsByChassis[String(row.chassis)] || [],
    }));

    const total = Number(countRows[0]?.total || 0);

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
    console.error("Service Action Master Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch Service Action Master records",
      error: error.message,
    });
  }
};

module.exports = {
  getServiceActionMaster,
};
