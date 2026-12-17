
// const { pool } = require("../config/db");
// const { syncChassisMaster } = require("../services/chassisMasterSyncService");

// const API_URL =
//   process.env.SALES_DELIVERY_API_URL ||
//   "https://eramsales.in/stock/delivery_ytd_api.php";

// const LOCK_NAME = "retention_sales_api_sync";

// const normalize = (value) =>
//   String(value ?? "").trim().replace(/\s+/g, " ").toUpperCase();

// function parseCSV(text) {
//   const rows = [];
//   let row = [];
//   let value = "";
//   let quoted = false;

//   for (let i = 0; i < text.length; i++) {
//     const char = text[i];
//     const next = text[i + 1];

//     if (char === '"' && quoted && next === '"') {
//       value += '"';
//       i++;
//     } else if (char === '"') {
//       quoted = !quoted;
//     } else if (char === "," && !quoted) {
//       row.push(value);
//       value = "";
//     } else if ((char === "\n" || char === "\r") && !quoted) {
//       if (char === "\r" && next === "\n") i++;

//       row.push(value);
//       if (row.some((cell) => cell.trim() !== "")) rows.push(row);

//       row = [];
//       value = "";
//     } else {
//       value += char;
//     }
//   }

//   if (value.length || row.length) {
//     row.push(value);
//     if (row.some((cell) => cell.trim() !== "")) rows.push(row);
//   }

//   if (!rows.length) return [];

//   const headers = rows.shift().map((header) =>
//     header.replace(/^\uFEFF/, "").trim()
//   );

//   return rows.map((cells) => {
//     const record = {};
//     headers.forEach((header, index) => {
//       record[header] = (cells[index] ?? "").trim();
//     });
//     return record;
//   });
// }

// function parseDate(value) {
//   if (!value) return null;

//   const match = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
//   if (!match) return null;

//   const [, year, month, day] = match;
//   const date = new Date(Date.UTC(+year, +month - 1, +day));

//   if (
//     date.getUTCFullYear() !== +year ||
//     date.getUTCMonth() !== +month - 1 ||
//     date.getUTCDate() !== +day
//   ) {
//     return null;
//   }

//   return `${year}-${month}-${day}`;
// }


// async function fetchSalesCsv() {
//   const maxAttempts = 3;
//   const timeoutMs = 300000; // 5 minutes

//   for (let attempt = 1; attempt <= maxAttempts; attempt++) {
//     try {
//       console.log(
//         `[SALES SYNC] Fetching API. Attempt ${attempt}/${maxAttempts}`
//       );

//       const response = await fetch(API_URL, {
//         signal: AbortSignal.timeout(timeoutMs),
//         headers: {
//           Accept: "text/csv,text/plain,*/*",
//         },
//       });

//       if (!response.ok) {
//         if (response.status >= 500 && attempt < maxAttempts) {
//           console.log(`[SALES SYNC] HTTP ${response.status}. Retrying...`);
//           await new Promise(resolve => setTimeout(resolve, attempt * 5000));
//           continue;
//         }

//         throw new Error(`Sales API returned HTTP ${response.status}`);
//       }

//       const csvText = await response.text();

//       if (!csvText.trim()) {
//         throw new Error("Sales API returned an empty response.");
//       }

//       console.log(
//         `[SALES SYNC] CSV downloaded successfully (${csvText.length} characters).`
//       );

//       return csvText;

//     } catch (error) {
//       console.error(
//         `[SALES SYNC] Attempt ${attempt} failed:`,
//         error.message
//       );

//       if (attempt === maxAttempts) {
//         throw error;
//       }

//       await new Promise(resolve =>
//         setTimeout(resolve, attempt * 10000)
//       );
//     }
//   }
// }


// // Shared function for manual and automatic sync.
// async function runSalesSync() {
//   let connection;
//   let lockAcquired = false;
//   let transactionStarted = false;

//   try {
//     connection = await pool.getConnection();

//     // Prevent simultaneous manual/automatic syncs.
//     const [lockRows] = await connection.query(
//       "SELECT GET_LOCK(?, 0) AS acquired",
//       [LOCK_NAME]
//     );

//     if (Number(lockRows[0]?.acquired) !== 1) {
//       throw new Error("Sales sync is already running. Try again later.");
//     }

//     lockAcquired = true;


//     // 1. Fetch API CSV with timeout and automatic retries.
//     const csvText = await fetchSalesCsv();

//     if (!csvText.trim()) {
//       throw new Error("Sales API returned an empty response.");
//     }

//     const apiRecords = parseCSV(csvText);

//     if (!apiRecords.length) {
//       throw new Error("No records found in the API CSV.");
//     }

//     // 2. Load SQL master mappings.
//     const [branches] = await connection.query(`
//   SELECT
//     d_code,
//     dms_name,
//     branch_name
//   FROM branch_master
//   WHERE branch_name IS NOT NULL
//     AND TRIM(branch_name) <> ''
// `);

//     const [models] = await connection.query(`
//       SELECT model_group, sub_segment
//       FROM model_master
//       WHERE is_active = 1
//     `);

//     // Branch mapping: D-Code, DMS Name and standard Branch Name
//     const branchCodeMap = new Map();
//     const branchDmsMap = new Map();
//     const branchNameMap = new Map();

//     for (const item of branches) {
//       const branchName = item.branch_name.trim();

//       if (item.d_code) {
//         branchCodeMap.set(normalize(item.d_code), branchName);
//       }

//       if (item.dms_name) {
//         branchDmsMap.set(normalize(item.dms_name), branchName);
//       }

//       branchNameMap.set(normalize(branchName), branchName);
//     }

//     const modelMap = new Map(
//       models.map((item) => [
//         normalize(item.model_group),
//         {
//           modelGroup: item.model_group.trim(),
//           segment: item.sub_segment?.trim() || null,
//         },
//       ])
//     );

//     // 3. Map and validate API records.
//     const report = {
//       apiRows: apiRecords.length,
//       validRows: 0,
//       skippedRows: 0,
//       unmatchedBranches: {},
//       unmatchedModels: {},
//       missingChassis: 0,
//       invalidDates: 0,
//       batchesCompleted: 0,
//       upsertedRows: 0,
//       branchMatchedByDCode: 0,
//       branchMatchedByDmsName: 0,
//       branchMatchedByBranchName: 0,
//     };

//     const mappedRecords = [];

//     for (const record of apiRecords) {
//       const chassis = normalize(record.Chassis_No);

//       if (!chassis) {
//         report.missingChassis++;
//         report.skippedRows++;
//         continue;
//       }

//       const branchCode = normalize(record.Dealer_Location_Code);
//       const modelKey = normalize(record.Model_Group);

//       // Priority 1: Dealer Location Code
//       let branchName = branchCodeMap.get(branchCode);

//       if (branchName) {
//         report.branchMatchedByDCode++;
//       } else {
//         // Priority 2: DMS alternate branch name
//         branchName = branchDmsMap.get(branchCode);

//         if (branchName) {
//           report.branchMatchedByDmsName++;
//         } else {
//           // Priority 3: Standard branch name
//           branchName = branchNameMap.get(branchCode);

//           if (branchName) {
//             report.branchMatchedByBranchName++;
//           }
//         }
//       }

//       const model = modelMap.get(modelKey);

//       if (!branchName) {
//         const key = branchCode || "(blank)";
//         report.unmatchedBranches[key] =
//           (report.unmatchedBranches[key] || 0) + 1;
//       }

//       // Standardize branch names before saving to Sales Data
//       if (branchName) {
//         const standardBranchNames = {
//           CALICUT: "Calicut",
//           THRISSUR: "Thrissur",
//           KANNUR: "Kannur",
//           MALAPPURAM: "Malappuram",
//           KASARAGOD: "Kasaragod",
//           KASARGOD: "Kasaragod",
//           "PALAKKAD-SR": "Palakkad",
//           "PALAKKAD - SR": "Palakkad",
//           PALAKKAD: "Palakkad",
//           PATTAMBI: "Pattambi",
//           WAYANAD: "Wayanad",
//           MUNDUR: "Mundur",
//           CHITTUR: "Chittur",
//         };

//         const normalizedBranch = normalize(branchName);

//         branchName =
//           standardBranchNames[normalizedBranch] || branchName;
//       }

//       if (!model) {
//         const key = modelKey || "(blank)";
//         report.unmatchedModels[key] =
//           (report.unmatchedModels[key] || 0) + 1;
//       }

//       if (!branchName || !model) {
//         report.skippedRows++;
//         continue;
//       }

//       const deliveryDate = parseDate(record.Delivery_Date);

//       if (record.Delivery_Date && !deliveryDate) {
//         report.invalidDates++;
//       }

//       mappedRecords.push([
//         deliveryDate,
//         chassis,
//         branchName,
//         model.modelGroup,
//         record.Customer_Name || null,
//         record.PIN_Code || null,
//         null,
//         model.segment,
//       ]);
//     }

//     report.validRows = mappedRecords.length;

//     // 4. UPSERT in batches.
//     await connection.beginTransaction();
//     transactionStarted = true;

//     const batchSize = 500;

//     for (let i = 0; i < mappedRecords.length; i += batchSize) {
//       const batch = mappedRecords.slice(i, i + batchSize);

//       const placeholders = batch
//         .map(() => "(?, ?, ?, ?, ?, ?, ?, ?)")
//         .join(", ");

//       const values = batch.flat();

//       const sql = `
//         INSERT INTO sales_data_combined
//         (
//           delivery_date,
//           chassis_no,
//           sale_branch,
//           model_group,
//           cust_name,
//           postal_code,
//           mobile_no,
//           segment
//         )
//         VALUES ${placeholders}
//         ON DUPLICATE KEY UPDATE
//           delivery_date = VALUES(delivery_date),
//           sale_branch = VALUES(sale_branch),
//           model_group = VALUES(model_group),
//           cust_name = VALUES(cust_name),
//           postal_code = VALUES(postal_code),
//           mobile_no = COALESCE(VALUES(mobile_no), mobile_no),
//           segment = VALUES(segment)
//       `;

//       await connection.query(sql, values);

//       report.batchesCompleted++;
//       report.upsertedRows += batch.length;
//     }

//     await connection.commit();
//     transactionStarted = false;

//     // ========================================
//     // 5. SYNC CHASSIS MASTER
//     // ========================================

//     try {
//       console.log("[SALES SYNC] Updating Chassis Master...");

//       const chassisSyncResult = await syncChassisMaster();

//       report.chassisMasterSync = chassisSyncResult;

//       console.log("[SALES SYNC] Chassis Master updated successfully.");

//     } catch (syncError) {
//       console.error(
//         "[SALES SYNC] Chassis Master sync failed:",
//         syncError.message
//       );

//       // Sales sync has already committed successfully.
//       // Do not report the Sales import itself as failed.
//       report.chassisMasterSync = {
//         success: false,
//         message: syncError.message,
//       };
//     }

//     console.log(
//       `[SALES SYNC] Success: ${report.upsertedRows} rows processed.`
//     );

//     return report;
//   } catch (error) {
//     if (connection && transactionStarted) {
//       await connection.rollback();
//     }

//     throw error;
//   } finally {
//     if (connection && lockAcquired) {
//       try {
//         await connection.query("SELECT RELEASE_LOCK(?)", [LOCK_NAME]);
//       } catch (error) {
//         console.error("[SALES SYNC] Lock release error:", error.message);
//       }
//     }

//     if (connection) connection.release();
//   }
// }

// // Manual admin endpoint.
// exports.syncSalesFromAPI = async (req, res) => {
//   try {
//     const report = await runSalesSync();

//     return res.status(200).json({
//       success: true,
//       message: "Sales API sync completed successfully.",
//       report,
//     });
//   } catch (error) {
//     console.error("[SALES SYNC] Error:", error);

//     return res.status(500).json({
//       success: false,
//       message: error.message || "Sales API sync failed.",
//     });
//   }
// };

// // Used by automatic scheduler.
// exports.runSalesSync = runSalesSync;




const { pool } = require("../config/db");
const { syncChassisMaster } = require("../services/chassisMasterSyncService");

const API_URL =
  process.env.SALES_DELIVERY_API_URL ||
  "https://cxm.eramsales.in/api/views/delivery-updated?photo=true";

const LOCK_NAME = "retention_sales_api_sync";

const normalize = (value) =>
  String(value ?? "").trim().replace(/\s+/g, " ").toUpperCase();

// --------------------------------------------------
// DATE PARSER
// --------------------------------------------------

function parseDate(value) {
  if (!value) return null;

  const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);

  if (!match) return null;

  const [, year, month, day] = match;

  const date = new Date(Date.UTC(+year, +month - 1, +day));

  if (
    date.getUTCFullYear() !== +year ||
    date.getUTCMonth() !== +month - 1 ||
    date.getUTCDate() !== +day
  ) {
    return null;
  }

  return `${year}-${month}-${day}`;
}

// --------------------------------------------------
// FETCH SALES API
// --------------------------------------------------


async function fetchSalesData() {
  const maxAttempts = 3;
  const timeoutMs = 300000;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      console.log(
        `[SALES SYNC] Fetching API. Attempt ${attempt}/${maxAttempts}`
      );

      const response = await fetch(API_URL, {
        signal: AbortSignal.timeout(timeoutMs),
        headers: {
          Accept: "application/json",
        },
      });

      if (!response.ok) {
        throw new Error(`Sales API returned HTTP ${response.status}`);
      }

      const responseText = await response.text();

      let result;

      try {
        result = JSON.parse(responseText);
      } catch {
        throw new Error(
          `API returned non-JSON response: ${responseText.slice(0, 150)}`
        );
      }

      if (!Array.isArray(result.data)) {
        throw new Error("Invalid API response: data array not found.");
      }

      if (result.data.length === 0) {
        throw new Error("Sales API returned zero records.");
      }

      console.log(
        `[SALES SYNC] Downloaded ${result.data.length} records.`
      );

      return result.data;

    } catch (error) {
      console.error(
        `[SALES SYNC] Attempt ${attempt} failed:`,
        error.message
      );

      if (attempt === maxAttempts) {
        throw error;
      }

      await new Promise(resolve =>
        setTimeout(resolve, attempt * 10000)
      );
    }
  }
}


// --------------------------------------------------
// SHARED SALES SYNC FUNCTION
// --------------------------------------------------

async function runSalesSync() {
  let connection;
  let lockAcquired = false;
  let transactionStarted = false;

  try {
    connection = await pool.getConnection();

    // Prevent simultaneous manual and automatic syncs.
    const [lockRows] = await connection.query(
      "SELECT GET_LOCK(?, 0) AS acquired",
      [LOCK_NAME]
    );

    if (Number(lockRows[0]?.acquired) !== 1) {
      throw new Error(
        "Sales sync is already running. Try again later."
      );
    }

    lockAcquired = true;

    // 1. Fetch API records.
    const apiRecords = await fetchSalesData();

    // 2. Load branch mappings.
    const [branches] = await connection.query(`
      SELECT
        cxm_branch_code,
        branch_name
      FROM branch_master
      WHERE branch_name IS NOT NULL
        AND TRIM(branch_name) <> ''
        AND cxm_branch_code IS NOT NULL
        AND TRIM(cxm_branch_code) <> ''
    `);

    // 3. Load model mappings.
    const [models] = await connection.query(`
      SELECT
        model_group,
        sub_segment
      FROM model_master
      WHERE is_active = 1
    `);

    // --------------------------------------------------
    // BRANCH MAP
    // API DMS_Branch / SAP_Branch -> CXM code -> Branch
    // --------------------------------------------------

    const branchCodeMap = new Map();

    for (const item of branches) {
      branchCodeMap.set(
        normalize(item.cxm_branch_code),
        item.branch_name.trim()
      );
    }

    // --------------------------------------------------
    // MODEL MAP
    // --------------------------------------------------

    const modelMap = new Map(
      models.map((item) => [
        normalize(item.model_group),
        {
          modelGroup: item.model_group.trim(),
          segment: item.sub_segment?.trim() || null,
        },
      ])
    );

    // --------------------------------------------------
    // REPORT
    // --------------------------------------------------

    const report = {
      apiRows: apiRecords.length,
      validRows: 0,
      skippedRows: 0,

      unmatchedBranches: {},
      unmatchedModels: {},

      missingChassis: 0,
      invalidDates: 0,

      batchesCompleted: 0,
      upsertedRows: 0,

      branchMatchedByCxmCode: 0,
      // branchMatchedBySapCode: 0,
    };

    const mappedRecords = [];

    // --------------------------------------------------
    // PROCESS API RECORDS
    // --------------------------------------------------

    for (const record of apiRecords) {
      const chassis = normalize(record.Chassis_No);

      if (!chassis) {
        report.missingChassis++;
        report.skippedRows++;
        continue;
      }

      const modelKey = normalize(record.Model_Group);

      // Try DMS branch code first.
      // If it doesn't match, try SAP branch code.
      const dmsBranchCode = normalize(record.DMS_Branch);


      let branchName = null;

      if (dmsBranchCode) {
        branchName = branchCodeMap.get(dmsBranchCode);

        if (branchName) {
          report.branchMatchedByCxmCode++;
        }
      }

      const model = modelMap.get(modelKey);

      // Record unmatched branches.
      if (!branchName) {
        const key = dmsBranchCode || "(blank)";

        report.unmatchedBranches[key] =
          (report.unmatchedBranches[key] || 0) + 1;
      }

      // Standardize branch names.
      if (branchName) {
        const standardBranchNames = {
          CALICUT: "Calicut",
          THRISSUR: "Thrissur",
          KANNUR: "Kannur",
          MALAPPURAM: "Malappuram",
          KASARAGOD: "Kasaragod",
          KASARGOD: "Kasaragod",
          "PALAKKAD-SR": "Palakkad",
          "PALAKKAD - SR": "Palakkad",
          PALAKKAD: "Palakkad",
          PATTAMBI: "Pattambi",
          WAYANAD: "Wayanad",
          MUNDUR: "Mundur",
          CHITTUR: "Chittur",
        };

        branchName =
          standardBranchNames[normalize(branchName)] ||
          branchName;
      }

      // Record unmatched models.
      if (!model) {
        const key = modelKey || "(blank)";

        report.unmatchedModels[key] =
          (report.unmatchedModels[key] || 0) + 1;
      }

      // Skip records without valid branch or model.
      if (!branchName || !model) {
        report.skippedRows++;
        continue;
      }

      // Delivery date.
      const deliveryDate = parseDate(record.Delivery_Date);

      if (record.Delivery_Date && !deliveryDate) {
        report.invalidDates++;
      }

      // Prepare MySQL row.
      mappedRecords.push([
        deliveryDate,
        chassis,
        normalize(record.Registration_Number) || null, // NEW
        branchName,
        model.modelGroup,
        record.Customer_Name || null,
        record.PIN_Code || null,
        record.Mobile || null,
        model.segment || record.Segment || null,
        record.remarks == null || String(record.remarks).trim() === ""
          ? null
          : String(record.remarks).trim(),

        // Welcome Call feedback fields
        record.delivery_time ?? null,
        record.ceremony ?? null,
        record.vehicle_cleanness ?? null,
        record.vehicle_condition ?? null,
        record.feature_explanation ?? null,
        record.home_installation ?? null,
        record.eram_connect ?? null,
        record.service_booking ?? null,
        record.permanent_reg ?? null,
        record.accessories_status ?? null,
        record.shield_status ?? null,
        record.rsa_status ?? null,
        record.document_handover ?? null,
        record.refund_status ?? null,
        record.connectivity_app ?? null,
        record.overall_satisfaction ?? null,
      ]);
    }

    report.validRows = mappedRecords.length;

    // --------------------------------------------------
    // UPSERT INTO SALES DATA
    // --------------------------------------------------

    await connection.beginTransaction();
    transactionStarted = true;

    const batchSize = 500;

    for (
      let i = 0;
      i < mappedRecords.length;
      i += batchSize
    ) {
      const batch = mappedRecords.slice(
        i,
        i + batchSize
      );

      const placeholders = batch
        .map(() => `(${Array(26).fill("?").join(", ")})`)
        .join(", ");

      const sql = `
  INSERT INTO sales_data_combined
  (
    delivery_date,
    chassis_no,
    registration_number,
    sale_branch,
    model_group,
    cust_name,
    postal_code,
    mobile_no,
    segment,
    d1_remarks,

    delivery_time,
    ceremony,
    vehicle_cleanness,
    vehicle_condition,
    feature_explanation,
    home_installation,
    eram_connect,
    service_booking,
    permanent_reg,
    accessories_status,
    shield_status,
    rsa_status,
    document_handover,
    refund_status,
    connectivity_app,
    overall_satisfaction
  )
  VALUES ${placeholders}

  ON DUPLICATE KEY UPDATE
    delivery_date = VALUES(delivery_date),
    registration_number = COALESCE(
    NULLIF(VALUES(registration_number), ''),
    registration_number
  ),
    sale_branch = VALUES(sale_branch),
    model_group = VALUES(model_group),
    cust_name = VALUES(cust_name),
    postal_code = VALUES(postal_code),

    mobile_no = COALESCE(VALUES(mobile_no), mobile_no),
    segment = VALUES(segment),
    d1_remarks = VALUES(d1_remarks),

    delivery_time = COALESCE(VALUES(delivery_time), delivery_time),
    ceremony = COALESCE(VALUES(ceremony), ceremony),
    vehicle_cleanness = COALESCE(VALUES(vehicle_cleanness), vehicle_cleanness),
    vehicle_condition = COALESCE(VALUES(vehicle_condition), vehicle_condition),
    feature_explanation = COALESCE(VALUES(feature_explanation), feature_explanation),
    home_installation = COALESCE(VALUES(home_installation), home_installation),
    eram_connect = COALESCE(VALUES(eram_connect), eram_connect),
    service_booking = COALESCE(VALUES(service_booking), service_booking),
    permanent_reg = COALESCE(VALUES(permanent_reg), permanent_reg),
    accessories_status = COALESCE(VALUES(accessories_status), accessories_status),
    shield_status = COALESCE(VALUES(shield_status), shield_status),
    rsa_status = COALESCE(VALUES(rsa_status), rsa_status),
    document_handover = COALESCE(VALUES(document_handover), document_handover),
    refund_status = COALESCE(VALUES(refund_status), refund_status),
    connectivity_app = COALESCE(VALUES(connectivity_app), connectivity_app),
    overall_satisfaction = COALESCE(VALUES(overall_satisfaction), overall_satisfaction)
`;

      await connection.query(sql, batch.flat());



      report.batchesCompleted++;
      report.upsertedRows += batch.length;

      console.log(
        `[SALES SYNC] Batch ${report.batchesCompleted} completed.`
      );
    }

    await connection.commit();
    transactionStarted = false;

    // --------------------------------------------------
    // SYNC CHASSIS MASTER
    // --------------------------------------------------

    try {
      console.log(
        "[SALES SYNC] Updating Chassis Master..."
      );

      report.chassisMasterSync =
        await syncChassisMaster();

      console.log(
        "[SALES SYNC] Chassis Master updated successfully."
      );
    } catch (syncError) {
      console.error(
        "[SALES SYNC] Chassis Master sync failed:",
        syncError.message
      );

      report.chassisMasterSync = {
        success: false,
        message: syncError.message,
      };
    }

    console.log(
      "[SALES SYNC] Completed successfully:",
      report
    );

    return report;

  } catch (error) {
    if (connection && transactionStarted) {
      await connection.rollback();
    }

    throw error;

  } finally {
    if (connection && lockAcquired) {
      try {
        await connection.query(
          "SELECT RELEASE_LOCK(?)",
          [LOCK_NAME]
        );
      } catch (error) {
        console.error(
          "[SALES SYNC] Lock release error:",
          error.message
        );
      }
    }

    if (connection) {
      connection.release();
    }
  }
}

// --------------------------------------------------
// MANUAL ADMIN SYNC API
// --------------------------------------------------

exports.syncSalesFromAPI = async (req, res) => {
  try {
    const report = await runSalesSync();

    return res.status(200).json({
      success: true,
      message: "Sales API sync completed successfully.",
      report,
    });

  } catch (error) {
    console.error("[SALES SYNC] Error:", error);

    return res.status(500).json({
      success: false,
      message:
        error.message || "Sales API sync failed.",
    });
  }
};

// Used by automatic scheduler.
exports.runSalesSync = runSalesSync;
