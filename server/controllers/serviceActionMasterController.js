
const { pool } = require("../config/db");



const getServiceActionMasterFilters = async (req, res) => {
  try {
    const [locations] = await pool.query(`
      SELECT DISTINCT
        bm.branch_name AS value
      FROM service_action sa
      INNER JOIN branch_master bm
        ON CONVERT(bm.d_code USING utf8mb4)
             COLLATE utf8mb4_unicode_ci =
           CONVERT(sa.location_code USING utf8mb4)
             COLLATE utf8mb4_unicode_ci
        AND bm.is_active = 1
      WHERE sa.location_code IS NOT NULL
        AND sa.location_code <> ''
        AND bm.branch_name IS NOT NULL
        AND bm.branch_name <> ''
      ORDER BY bm.branch_name
    `);

    const [subSegments] = await pool.query(`
      SELECT DISTINCT
        mm.sub_segment AS value
      FROM service_action sa
      INNER JOIN model_master mm
        ON UPPER(TRIM(CONVERT(mm.model_group USING utf8mb4)))
             COLLATE utf8mb4_unicode_ci =
           UPPER(TRIM(CONVERT(sa.model_name USING utf8mb4)))
             COLLATE utf8mb4_unicode_ci
        AND mm.is_active = 1
      WHERE sa.model_name IS NOT NULL
        AND sa.model_name <> ''
        AND mm.sub_segment IS NOT NULL
        AND mm.sub_segment <> ''
      ORDER BY mm.sub_segment
    `);

    const [modelNames] = await pool.query(`
  SELECT DISTINCT
    TRIM(model_name) AS value
  FROM service_action
  WHERE model_name IS NOT NULL
    AND TRIM(model_name) <> ''
  ORDER BY value
`);

    return res.json({
      success: true,
      locations: locations.map((item) => item.value),
      subSegments: subSegments.map((item) => item.value),
      modelNames: modelNames.map((item) => item.value),
    });
  } catch (error) {
    console.error("Service Action Master Filters Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to load Service Action Master filters",
    });
  }
};


// GET SERVICE ACTION MASTER
// One row per unique chassis, with mapped branch and subsegment.
const getServiceActionMaster = async (req, res) => {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(
      100,
      Math.max(1, Number.parseInt(req.query.limit, 10) || 25)
    );
    const offset = (page - 1) * limit;

    const search = String(req.query.search || "").trim();
    const complaintCode = String(req.query.complaintCode || "").trim();
    const complaintDescription = String(
      req.query.complaintDescription || ""
    ).trim();
    const locationName = String(req.query.locationName || "").trim();
    const subSegment = String(req.query.subSegment || "").trim();
    const modelName = String(req.query.modelName || "").trim();

    const conditions = [
      "sa.chassis IS NOT NULL",
      "sa.chassis <> ''",
    ];

    const params = [];

    // Global search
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
          OR EXISTS (
            SELECT 1
            FROM branch_master gb
            WHERE gb.d_code = sa.location_code
              AND gb.is_active = 1
              AND gb.branch_name LIKE ?
          )
          OR EXISTS (
            SELECT 1
            FROM model_master gm
            WHERE UPPER(TRIM(gm.model_group)) =
                  UPPER(TRIM(sa.model_name))
              AND gm.is_active = 1
              AND gm.sub_segment LIKE ?
          )
        )
      `);

      params.push(
        value, value, value, value,
        value, value, value, value
      );
    }

    // Location filter: Service Action location code -> branch master.

    if (locationName) {
      conditions.push(`
    EXISTS (
      SELECT 1
      FROM branch_master bf
      WHERE
        CONVERT(bf.d_code USING utf8mb4)
          COLLATE utf8mb4_unicode_ci
        =
        CONVERT(sa.location_code USING utf8mb4)
          COLLATE utf8mb4_unicode_ci

        AND bf.is_active = 1

        AND CONVERT(bf.branch_name USING utf8mb4)
          COLLATE utf8mb4_unicode_ci LIKE
          CONVERT(? USING utf8mb4)
          COLLATE utf8mb4_unicode_ci
    )
  `);

      params.push(`%${locationName}%`);
    }


    // Subsegment filter: Service Action model name -> model master.
    if (subSegment) {
      conditions.push(`
    EXISTS (
      SELECT 1
      FROM model_master mf
      WHERE
        UPPER(TRIM(CONVERT(mf.model_group USING utf8mb4)))
          COLLATE utf8mb4_unicode_ci
        =
        UPPER(TRIM(CONVERT(sa.model_name USING utf8mb4)))
          COLLATE utf8mb4_unicode_ci

        AND mf.is_active = 1

        AND CONVERT(mf.sub_segment USING utf8mb4)
          COLLATE utf8mb4_unicode_ci LIKE
          CONVERT(? USING utf8mb4)
          COLLATE utf8mb4_unicode_ci
    )
  `);

      params.push(`%${subSegment}%`);
    }

    // Model name filter
    if (modelName) {
      conditions.push(`
    CONVERT(sa.model_name USING utf8mb4)
      COLLATE utf8mb4_unicode_ci LIKE
    CONVERT(? USING utf8mb4)
      COLLATE utf8mb4_unicode_ci
  `);

      params.push(`%${modelName}%`);
    }

    // Complaint code and description must match the same complaint row.
    if (complaintCode || complaintDescription) {
      const complaintConditions = ["cf.chassis = sa.chassis"];

      if (complaintCode) {
        complaintConditions.push("cf.complaint_code LIKE ?");
        params.push(`%${complaintCode}%`);
      }

      if (complaintDescription) {
        complaintConditions.push("cf.complaint_description LIKE ?");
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

    // Fetch only the requested page.
    // Master joins map location and model values.

    const [masterRows] = await pool.query(
      `
   SELECT
  sa.chassis,

  MAX(
    CONVERT(
      COALESCE(NULLIF(bm.branch_name, ''), sa.location_name)
      USING utf8mb4
    ) COLLATE utf8mb4_unicode_ci
  ) AS location_name,

  MAX(
    CONVERT(sa.model_name USING utf8mb4)
    COLLATE utf8mb4_unicode_ci
  ) AS model_name,

  MAX(
    CONVERT(mm.sub_segment USING utf8mb4)
    COLLATE utf8mb4_unicode_ci
  ) AS sub_segment,

  MAX(sa.segment) AS segment,
  MAX(sa.release_date) AS release_date

    FROM service_action sa

   LEFT JOIN branch_master bm
  ON CONVERT(bm.d_code USING utf8mb4) COLLATE utf8mb4_unicode_ci =
     CONVERT(sa.location_code USING utf8mb4) COLLATE utf8mb4_unicode_ci
  AND bm.is_active = 1

LEFT JOIN model_master mm
  ON UPPER(TRIM(CONVERT(mm.model_group USING utf8mb4))) COLLATE utf8mb4_unicode_ci =
     UPPER(TRIM(CONVERT(sa.model_name USING utf8mb4))) COLLATE utf8mb4_unicode_ci
  AND mm.is_active = 1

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

    // Fetch complaints for the current page only.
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

      complaintsByChassis = complaintRows.reduce((result, row) => {
        const key = String(row.chassis);

        if (!result[key]) {
          result[key] = [];
        }

        result[key].push({
          complaintCode: row.complaint_code,
          complaintDescription: row.complaint_description,
        });

        return result;
      }, {});
    }

    const records = masterRows.map((row) => ({
      ...row,
      complaints: complaintsByChassis[String(row.chassis)] || [],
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
  getServiceActionMasterFilters,
};