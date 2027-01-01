import * as XLSX from "xlsx";

import { useEffect, useMemo, useState, useCallback } from "react";

import { useOutletContext } from "react-router-dom";
import {
  FiCalendar,
  FiRefreshCw,
  FiSave,
  FiCheckCircle,
  FiAlertCircle,
  FiTruck,
  FiEye,
  FiArrowLeft,
  FiShare2,
} from "react-icons/fi";

import api from "../services/api";
import "./DailyVehicleStatus.css";

const CATEGORIES = ["BEV", "PV", "CV", "LMM", "BS"];

const getToday = () => {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
};

const formatDate = (value) => {
  if (!value) return "—";
  const [year, month, day] = value.split("-");
  return `${day}-${month}-${year}`;
};

const createEmptyDetails = (previousBalances = {}) =>
  CATEGORIES.map((category) => ({
    vehicle_category: category,
    opening_count: Number(previousBalances[category] || 0),
    inflow_count: 0,
    delivered_count: 0,
  }));

const REPORT_ROWS = [
  { label: "OPENING VEHICLE COUNT (A)", field: "opening_count" },
  { label: "INFLOW VEHICLE (B)", field: "inflow_count" },
  {
    label: "TOTAL (C) = (A) + (B)",
    field: "total_count",
    className: "dvs-total-row",
  },
  {
    label: "VEHICLE DELIVERED (D)",
    field: "delivered_count",
    className: "dvs-delivered-row",
  },
  {
    label: "BALANCE VEHICLE (C) - (D)",
    field: "balance_count",
    className: "dvs-balance-row",
  },
];

const createAdminVehicleStatusExcel = ({
  branches,
  date,
  submitted,
  pending,
  getValue,
}) => {
  const workbook = XLSX.utils.book_new();

  // SHEET 1: SUMMARY
  const summaryRows = [
    ["DAILY VEHICLE STATUS - ALL BRANCHES"],
    ["Report Date", formatDate(date)],
    ["Total Branches", branches.length],
    ["Submitted", submitted],
    ["Pending", pending],
    [],
    ["Branch", "Submission Status"],
    ...branches.map((branch) => [
      branch.branch_name || "Branch",
      branch.has_report ? "Submitted" : "Pending",
    ]),
  ];

  const summarySheet = XLSX.utils.aoa_to_sheet(summaryRows);

  summarySheet["!cols"] = [{ wch: 32 }, { wch: 22 }];

  summarySheet["!merges"] = [
    {
      s: { r: 0, c: 0 },
      e: { r: 0, c: 1 },
    },
  ];

  XLSX.utils.book_append_sheet(workbook, summarySheet, "Summary");

  // SHEET 2: BRANCH DETAILS
  const detailRows = [
    ["DAILY VEHICLE STATUS - BRANCH DETAILS"],
    ["Report Date", formatDate(date)],
    [],
    [
      "Branch",
      "Submission Status",
      "Metric",
      "BEV",
      "PV",
      "CV",
      "LMM",
      "BS",
      "Total",
    ],
  ];

  branches.forEach((branch) => {
    const branchName = branch.branch_name || "Branch";

    const status = branch.has_report ? "Submitted" : "Pending";

    REPORT_ROWS.forEach((row) => {
      const values = CATEGORIES.map((category) =>
        branch.has_report ? getValue(branch, category, row.field) : 0,
      );

      detailRows.push([
        branchName,
        status,
        row.label,
        ...values,
        branch.has_report ? Number(branch.totals?.[row.field] || 0) : 0,
      ]);
    });

    detailRows.push([]);
  });

  const detailSheet = XLSX.utils.aoa_to_sheet(detailRows);

  detailSheet["!cols"] = [
    { wch: 24 },
    { wch: 18 },
    { wch: 31 },
    { wch: 12 },
    { wch: 12 },
    { wch: 12 },
    { wch: 12 },
    { wch: 12 },
    { wch: 14 },
  ];

  detailSheet["!merges"] = [
    {
      s: { r: 0, c: 0 },
      e: { r: 0, c: 8 },
    },
  ];

  XLSX.utils.book_append_sheet(workbook, detailSheet, "Branch Details");

  const buffer = XLSX.write(workbook, {
    bookType: "xlsx",
    type: "array",
  });

  return new File([buffer], `daily-vehicle-status-all-${date}.xlsx`, {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
};

const shareVehicleStatusExcel = async (file, message) => {
  // Try native sharing first (mainly supported on mobile).
  if (navigator.share && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({
        files: [file],
        title: "Daily Vehicle Status",
        text: message,
      });

      return "shared";
    } catch (error) {
      // User intentionally cancelled sharing.
      if (error.name === "AbortError") {
        return "cancelled";
      }

      // Continue to download fallback for permission errors.
      console.warn("Native sharing unavailable:", error);
    }
  }

  // Download Excel file.
  const url = URL.createObjectURL(file);

  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = file.name;

  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();

  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 5000);

  // Open WhatsApp with the report caption.
  window.location.href = `https://wa.me/?text=${encodeURIComponent(
    `${message}\n\nPlease attach the downloaded Excel report.`,
  )}`;

  return "downloaded";
};

const formatShareNumber = (value) => Number(value || 0).toLocaleString("en-IN");

const createVehicleStatusImage = async ({
  title,
  subtitle,
  sections,
  fileName,
}) => {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Unable to create report image.");

  const width = 1200;
  const left = 44;
  const right = width - 44;
  const labelWidth = 390;
  const dataWidth = (right - left - labelWidth) / 6;
  const rowHeight = 47;
  const sectionHeaderHeight = 48;
  const tableHeaderHeight = 42;
  const sectionGap = 24;
  const headerHeight = 174;
  const totalRows = sections.reduce(
    (sum, section) => sum + (section.rows?.length || 0),
    0,
  );
  const height =
    headerHeight +
    sections.reduce(
      (sum, section) =>
        sum +
        sectionHeaderHeight +
        tableHeaderHeight +
        (section.rows?.length || 0) * rowHeight +
        sectionGap,
      0,
    ) +
    42;

  canvas.width = width;
  canvas.height = Math.max(height, 420);

  // Background and branded report header.
  ctx.fillStyle = "#f4f6f8";
  ctx.fillRect(0, 0, width, canvas.height);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, 142);
  ctx.fillStyle = "#ef6c00";
  ctx.fillRect(0, 0, 12, 142);

  ctx.fillStyle = "#d95f00";
  ctx.font = "700 17px Arial";
  ctx.fillText("DAILY VEHICLE STATUS", left, 42);
  ctx.fillStyle = "#263238";
  ctx.font = "700 34px Arial";
  ctx.fillText(title, left, 86);
  ctx.fillStyle = "#6b7780";
  ctx.font = "500 18px Arial";
  ctx.fillText(subtitle, left, 119);

  let y = headerHeight;
  sections.forEach((section, sectionIndex) => {
    // Each branch gets a clearly separated table.
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(left, y, right - left, sectionHeaderHeight);
    ctx.strokeStyle = "#e4e8ec";
    ctx.strokeRect(left, y, right - left, sectionHeaderHeight);
    ctx.fillStyle = "#d95f00";
    ctx.font = "700 19px Arial";
    ctx.fillText(section.name || "BRANCH", left + 16, y + 30);
    ctx.textAlign = "right";
    ctx.fillStyle = section.submitted ? "#21834d" : "#b75b0b";
    ctx.font = "700 14px Arial";
    ctx.fillText(
      section.submitted ? "SUBMITTED" : "PENDING",
      right - 16,
      y + 29,
    );
    ctx.textAlign = "left";
    y += sectionHeaderHeight;

    // Column header.
    ctx.fillStyle = "#edf1f4";
    ctx.fillRect(left, y, right - left, tableHeaderHeight);
    ctx.strokeStyle = "#dce2e7";
    ctx.strokeRect(left, y, right - left, tableHeaderHeight);
    ctx.fillStyle = "#45525d";
    ctx.font = "700 14px Arial";
    ctx.fillText("VEHICLE STATUS", left + 14, y + 27);
    CATEGORIES.forEach((category, index) => {
      const x = left + labelWidth + dataWidth * index;
      ctx.textAlign = "center";
      ctx.fillText(category, x + dataWidth / 2, y + 27);
    });
    ctx.textAlign = "center";
    ctx.fillText("TOTAL", right - dataWidth / 2, y + 27);
    ctx.textAlign = "left";
    y += tableHeaderHeight;

    section.rows.forEach((row, rowIndex) => {
      const rowY = y + rowIndex * rowHeight;
      const isBalance = row.field === "balance_count";
      const isTotal = row.field === "total_count";
      const isDelivered = row.field === "delivered_count";
      ctx.fillStyle = isBalance
        ? "#edf8f1"
        : isTotal
          ? "#fff3e8"
          : isDelivered
            ? "#fff8ed"
            : rowIndex % 2
              ? "#fafbfc"
              : "#ffffff";
      ctx.fillRect(left, rowY, right - left, rowHeight);
      ctx.strokeStyle = "#e9edf0";
      ctx.strokeRect(left, rowY, right - left, rowHeight);
      ctx.fillStyle = "#394650";
      ctx.font = `${isTotal || isBalance ? "700" : "500"} 14px Arial`;
      ctx.fillText(row.label, left + 14, rowY + 29);

      (row.values || []).forEach((value, index) => {
        const x = left + labelWidth + dataWidth * index;
        ctx.textAlign = "center";
        ctx.fillStyle = isBalance ? "#197345" : "#34414b";
        ctx.font = `${isTotal || isBalance ? "700" : "500"} 15px Arial`;
        ctx.fillText(formatShareNumber(value), x + dataWidth / 2, rowY + 29);
      });
      ctx.textAlign = "center";
      ctx.fillStyle = isBalance ? "#197345" : "#263238";
      ctx.font = "700 15px Arial";
      ctx.fillText(
        formatShareNumber(row.total),
        right - dataWidth / 2,
        rowY + 29,
      );
      ctx.textAlign = "left";
    });
    y += section.rows.length * rowHeight + sectionGap;
  });

  ctx.fillStyle = "#7a858e";
  ctx.font = "12px Arial";
  ctx.fillText("Generated from Daily Vehicle Status", left, canvas.height - 18);

  const blob = await new Promise((resolve, reject) =>
    canvas.toBlob(
      (result) =>
        result
          ? resolve(result)
          : reject(new Error("Could not generate report image.")),
      "image/png",
    ),
  );

  return new File([blob], fileName, { type: "image/png" });
};

const shareVehicleStatusImage = async (file, message) => {
  if (navigator.share && navigator.canShare?.({ files: [file] })) {
    await navigator.share({
      files: [file],
      title: "Daily Vehicle Status",
      text: message,
    });
    return "shared";
  }

  // Fallback: save the image and open WhatsApp with a ready caption.
  const url = URL.createObjectURL(file);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = file.name;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);

  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(
    `${message}\n\nThe report image has been downloaded. Please attach it in this chat.`,
  )}`;
  window.open(whatsappUrl, "_blank", "noopener,noreferrer");
  return "downloaded";
};

function PageHeader({ admin, individual }) {
  return (
    <div className="dvs-header">
      <div className="dvs-header-title">
        <div className="dvs-breadcrumb">
          DATA MANAGEMENT <span>/</span> DAILY VEHICLE STATUS
        </div>

        <h2>Daily Vehicle Status Report</h2>

        <p>
          {individual
            ? "Individual branch vehicle position"
            : admin
              ? "Consolidated branch-wise vehicle position"
              : "Daily branch-wise vehicle position"}
        </p>
      </div>

      <div className="dvs-header-icon">
        <FiTruck />
      </div>
    </div>
  );
}

/* ==========================================
   ADMIN CONSOLIDATED REPORT
========================================== */

function AdminConsolidatedReport() {
  const [date, setDate] = useState(getToday());
  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedBranchId, setSelectedBranchId] = useState(null);
  const [sharingAll, setSharingAll] = useState(false);
  const [shareError, setShareError] = useState("");

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const response = await api.get("/daily-vehicle-status/all", {
        params: { date },
      });

      setBranches(response.data.branches || []);
    } catch (err) {
      setError(
        err.response?.data?.message ||
          "Unable to load consolidated vehicle reports.",
      );
    } finally {
      setLoading(false);
    }
  }, [date]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const submitted = branches.filter((branch) => branch.has_report).length;
  const pending = branches.length - submitted;

  const getValue = (branch, category, field) => {
    const detail = branch.details?.find(
      (item) => item.vehicle_category === category,
    );

    return detail ? Number(detail[field] || 0) : 0;
  };

  const handleShareAll = async () => {
    if (!branches.length) return;

    setSharingAll(true);
    setShareError("");

    try {
      const file = createAdminVehicleStatusExcel({
        branches,
        date,
        submitted,
        pending,
        getValue,
      });

      await shareVehicleStatusExcel(
        file,
        `Daily Vehicle Status — All Branches
Date: ${formatDate(date)}
Total Branches: ${branches.length}
Submitted: ${submitted}
Pending: ${pending}`,
      );
    } catch (err) {
      if (err.name !== "AbortError") {
        setShareError(err.message || "Unable to share Excel report.");
      }
    } finally {
      setSharingAll(false);
    }
  };

  if (selectedBranchId !== null) {
    return (
      <BranchDailyVehicleStatus
        key={selectedBranchId}
        initialBranchId={selectedBranchId}
        initialDate={date}
        onBack={() => setSelectedBranchId(null)}
      />
    );
  }

  return (
    <div className="dvs-page">
      <div className="dvs-hero">
        <PageHeader admin />
        <div className="dvs-summary">
          <div className="dvs-summary-card">
            <span>TOTAL BRANCHES</span>
            <strong>{branches.length}</strong>
          </div>

          <div className="dvs-summary-card dvs-summary-success">
            <span>SUBMITTED</span>
            <strong>{submitted}</strong>
          </div>

          <div className="dvs-summary-card dvs-summary-warning">
            <span>PENDING</span>
            <strong>{pending}</strong>
          </div>
        </div>
      </div>

      <div className="dvs-toolbar">
        <div className="dvs-filter-group">
          <div className="dvs-filter">
            <label htmlFor="dvs-admin-date">
              <FiCalendar /> REPORT DATE
            </label>

            <input
              id="dvs-admin-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>
        </div>

        <div className="dvs-toolbar-actions">
          <button
            type="button"
            className="dvs-button dvs-button-share"
            onClick={handleShareAll}
            disabled={loading || sharingAll || !branches.length}
          >
            <FiShare2 />
            <span>{sharingAll ? "Preparing Excel..." : "Share Excel"}</span>
          </button>
          <button
            type="button"
            className="dvs-button dvs-button-light"
            onClick={loadReports}
            disabled={loading}
          >
            <FiRefreshCw className={loading ? "dvs-spin" : ""} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="dvs-alert dvs-alert-error">
          <FiAlertCircle />
          <span>{error}</span>
        </div>
      )}
      {shareError && (
        <div className="dvs-alert dvs-alert-error">
          <FiAlertCircle />
          <span>{shareError}</span>
        </div>
      )}

      <div className="dvs-content-card dvs-admin-content">
        {loading && branches.length === 0 ? (
          <div className="dvs-message">
            <FiRefreshCw className="dvs-spin" />
            <span>Loading branch reports...</span>
          </div>
        ) : branches.length === 0 ? (
          <div className="dvs-message">No active branches found.</div>
        ) : (
          <div className="dvs-admin-branches">
            {branches.map((branch) => (
              <section className="dvs-admin-branch" key={branch.branch_id}>
                <div className="dvs-branch-header">
                  <div className="dvs-branch-name">
                    {branch.branch_name?.toUpperCase()}
                    <span> / {formatDate(date)}</span>
                  </div>

                  <div className="dvs-branch-actions">
                    <span
                      className={`dvs-status ${
                        branch.has_report
                          ? "dvs-status-submitted"
                          : "dvs-status-pending"
                      }`}
                    >
                      {branch.has_report ? "SUBMITTED" : "PENDING"}
                    </span>

                    <button
                      type="button"
                      className="dvs-button dvs-view-button"
                      onClick={() =>
                        setSelectedBranchId(String(branch.branch_id))
                      }
                    >
                      <FiEye />
                      <span>View</span>
                    </button>
                  </div>
                </div>

                <div className="dvs-table-scroll">
                  <table className="dvs-table dvs-admin-table">
                    <thead>
                      <tr>
                        <th className="dvs-label-column">{formatDate(date)}</th>

                        {CATEGORIES.map((category) => (
                          <th key={category}>{category}</th>
                        ))}

                        <th className="dvs-total-head">TOTAL</th>
                      </tr>
                    </thead>

                    <tbody>
                      {REPORT_ROWS.map((row) => (
                        <tr key={row.field} className={row.className || ""}>
                          <td className="dvs-row-label">{row.label}</td>

                          {CATEGORIES.map((category) => (
                            <td key={category}>
                              {branch.has_report
                                ? getValue(
                                    branch,
                                    category,
                                    row.field,
                                  ).toLocaleString("en-IN")
                                : "—"}
                            </td>
                          ))}

                          <td className="dvs-total-cell">
                            {branch.has_report
                              ? Number(
                                  branch.totals?.[row.field] || 0,
                                ).toLocaleString("en-IN")
                              : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ==========================================
   INDIVIDUAL BRANCH REPORT
========================================== */

function BranchDailyVehicleStatus({
  initialBranchId = "",
  initialDate = getToday(),
  onBack,
}) {
  const { user } = useOutletContext();

  const [branches, setBranches] = useState([]);
  const [branchId, setBranchId] = useState(
    initialBranchId ? String(initialBranchId) : "",
  );
  const [date, setDate] = useState(initialDate);

  const [details, setDetails] = useState(createEmptyDetails());
  const [reportId, setReportId] = useState(null);

  const [loadingBranches, setLoadingBranches] = useState(true);
  const [loadingReport, setLoadingReport] = useState(false);
  const [saving, setSaving] = useState(false);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [sharingReport, setSharingReport] = useState(false);
  const [shareError, setShareError] = useState("");

  const today = getToday();
  const isManager = user?.role === "manager";
  const isAdmin = user?.role === "admin";

  const canEdit = isAdmin || (isManager && date === today);

  useEffect(() => {
    let active = true;

    const loadBranches = async () => {
      setLoadingBranches(true);
      setError("");

      try {
        const response = await api.get("/daily-vehicle-status/branches");

        if (!active) return;

        const list = response.data.branches || [];
        setBranches(list);

        if (list.length) {
          const requestedBranch = list.find(
            (branch) => String(branch.id) === String(initialBranchId),
          );

          setBranchId(
            requestedBranch ? String(requestedBranch.id) : String(list[0].id),
          );
        } else {
          setBranchId("");
        }
      } catch (err) {
        if (active) {
          setError(err.response?.data?.message || "Unable to load branches.");
        }
      } finally {
        if (active) setLoadingBranches(false);
      }
    };

    loadBranches();

    return () => {
      active = false;
    };
  }, [initialBranchId]);

  useEffect(() => {
    if (!branchId || !date) return;

    let active = true;

    const loadReport = async () => {
      setLoadingReport(true);
      setError("");
      setSuccess("");

      try {
        const response = await api.get("/daily-vehicle-status", {
          params: { branchId, date },
        });

        if (!active) return;

        const data = response.data;

        if (data.exists && data.report) {
          setReportId(data.report.id);

          setDetails(
            CATEGORIES.map((category) => {
              const existing = data.report.details?.find(
                (item) => item.vehicle_category === category,
              );

              return {
                vehicle_category: category,
                opening_count: Number(existing?.opening_count || 0),
                inflow_count: Number(existing?.inflow_count || 0),
                delivered_count: Number(existing?.delivered_count || 0),
              };
            }),
          );
        } else {
          setReportId(null);
          setDetails(createEmptyDetails(data.previousBalances || {}));
        }
      } catch (err) {
        if (!active) return;

        setError(
          err.response?.data?.message ||
            "Unable to load vehicle status report.",
        );

        setReportId(null);
        setDetails(createEmptyDetails());
      } finally {
        if (active) setLoadingReport(false);
      }
    };

    loadReport();

    return () => {
      active = false;
    };
  }, [branchId, date, refreshKey]);

  const selectedBranch = branches.find(
    (branch) => String(branch.id) === String(branchId),
  );

  const updateDetail = (category, field, value) => {
    if (!canEdit) return;

    setDetails((previous) =>
      previous.map((item) =>
        item.vehicle_category === category
          ? {
              ...item,
              [field]: value === "" ? "" : Math.max(0, Number(value)),
            }
          : item,
      ),
    );
  };

  const calculatedDetails = useMemo(
    () =>
      details.map((item) => {
        const opening = Number(item.opening_count) || 0;
        const inflow = Number(item.inflow_count) || 0;
        const delivered = Number(item.delivered_count) || 0;
        const total = opening + inflow;

        return {
          ...item,
          total,
          balance: total - delivered,
        };
      }),
    [details],
  );

  const totals = useMemo(
    () =>
      calculatedDetails.reduce(
        (result, item) => ({
          opening: result.opening + (Number(item.opening_count) || 0),
          inflow: result.inflow + (Number(item.inflow_count) || 0),
          total: result.total + item.total,
          delivered: result.delivered + (Number(item.delivered_count) || 0),
          balance: result.balance + item.balance,
        }),
        {
          opening: 0,
          inflow: 0,
          total: 0,
          delivered: 0,
          balance: 0,
        },
      ),
    [calculatedDetails],
  );

  const handleShareReport = async () => {
    if (!branchId || !selectedBranch || loadingReport) return;
    setSharingReport(true);
    setShareError("");
    try {
      const fields = {
        opening_count: "opening_count",
        inflow_count: "inflow_count",
        total_count: "total",
        delivered_count: "delivered_count",
        balance_count: "balance",
      };
      const sections = [
        {
          name: selectedBranch.branchName?.toUpperCase() || "BRANCH",
          submitted: Boolean(reportId),
          rows: REPORT_ROWS.map((row) => ({
            label: row.label,
            field: row.field,
            values: calculatedDetails.map((item) => item[fields[row.field]]),
            total:
              totals[
                row.field === "opening_count"
                  ? "opening"
                  : row.field === "inflow_count"
                    ? "inflow"
                    : row.field === "total_count"
                      ? "total"
                      : row.field === "delivered_count"
                        ? "delivered"
                        : "balance"
              ],
          })),
        },
      ];
      const file = await createVehicleStatusImage({
        title: selectedBranch.branchName || "Branch Report",
        subtitle: `Daily vehicle position • ${formatDate(date)}`,
        sections,
        fileName: `daily-vehicle-status-${String(
          selectedBranch.branchName || "branch",
        )
          .replace(/[^a-z0-9]+/gi, "-")
          .toLowerCase()}-${date}.png`,
      });
      await shareVehicleStatusImage(
        file,
        `Daily Vehicle Status\nBranch: ${selectedBranch.branchName}\nDate: ${formatDate(date)}`,
      );
    } catch (err) {
      if (err.name !== "AbortError") {
        setShareError(err.message || "Unable to share vehicle status report.");
      }
    } finally {
      setSharingReport(false);
    }
  };

  const handleSave = async () => {
    setError("");
    setSuccess("");

    const invalid = calculatedDetails.some((item) => {
      const opening = Number(item.opening_count);
      const inflow = Number(item.inflow_count);
      const delivered = Number(item.delivered_count);

      return (
        !Number.isInteger(opening) ||
        !Number.isInteger(inflow) ||
        !Number.isInteger(delivered) ||
        opening < 0 ||
        inflow < 0 ||
        delivered < 0 ||
        delivered > item.total
      );
    });

    if (!branchId || !date || invalid) {
      setError(
        "Check branch, date and vehicle counts. Delivered cannot exceed Total.",
      );
      return;
    }

    setSaving(true);

    try {
      const payload = {
        branchId: Number(branchId),
        date,
        details: calculatedDetails.map((item) => ({
          vehicle_category: item.vehicle_category,
          opening_count: Number(item.opening_count),
          inflow_count: Number(item.inflow_count),
          delivered_count: Number(item.delivered_count),
        })),
      };

      if (reportId) {
        await api.put(`/daily-vehicle-status/${reportId}`, payload);
        setSuccess("Report updated successfully.");
      } else {
        const response = await api.post("/daily-vehicle-status", payload);
        setReportId(response.data.reportId);
        setSuccess("Report saved successfully.");
      }

      setRefreshKey((value) => value + 1);
    } catch (err) {
      setError(
        err.response?.data?.message || "Unable to save vehicle status report.",
      );
    } finally {
      setSaving(false);
    }
  };

  const renderInput = (item, field) => (
    <td key={item.vehicle_category} className="dvs-input-cell">
      <input
        type="number"
        min="0"
        step="1"
        inputMode="numeric"
        value={item[field]}
        disabled={!canEdit}
        onChange={(e) =>
          updateDetail(item.vehicle_category, field, e.target.value)
        }
      />
    </td>
  );

  return (
    <div className="dvs-page">
      <div className="dvs-hero dvs-hero-single">
        <PageHeader admin={isAdmin} individual={Boolean(onBack)} />
      </div>

      <div className="dvs-toolbar">
        <div className="dvs-filter-group">
          {onBack && (
            <button
              type="button"
              className="dvs-button dvs-button-light dvs-back-button"
              onClick={onBack}
            >
              <FiArrowLeft />
              <span>All Branches</span>
            </button>
          )}

          <div className="dvs-filter">
            <label htmlFor="dvs-branch">BRANCH</label>

            <select
              id="dvs-branch"
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              disabled={loadingBranches || !branches.length}
            >
              {!branches.length && (
                <option value="">No branches available</option>
              )}

              {branches.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.branchName}
                </option>
              ))}
            </select>
          </div>

          <div className="dvs-filter">
            <label htmlFor="dvs-date">
              <FiCalendar /> REPORT DATE
            </label>

            <input
              id="dvs-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>
        </div>

        <button
          type="button"
          className="dvs-button dvs-button-light"
          onClick={() => setRefreshKey((value) => value + 1)}
          disabled={loadingReport || !branchId}
        >
          <FiRefreshCw className={loadingReport ? "dvs-spin" : ""} />
          <span>Refresh</span>
        </button>
      </div>

      {isManager && date !== today && (
        <div className="dvs-alert dvs-alert-warning">
          <FiAlertCircle />
          <span>Historical reports are view only for managers.</span>
        </div>
      )}

      {error && (
        <div className="dvs-alert dvs-alert-error">
          <FiAlertCircle />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="dvs-alert dvs-alert-success">
          <FiCheckCircle />
          <span>{success}</span>
          <button
            type="button"
            className="dvs-inline-share"
            onClick={handleShareReport}
            disabled={sharingReport || loadingReport}
          >
            <FiShare2 />
            Share report
          </button>
        </div>
      )}
      {shareError && (
        <div className="dvs-alert dvs-alert-error">
          <FiAlertCircle />
          <span>{shareError}</span>
        </div>
      )}

      <div className="dvs-content-card dvs-individual-content">
        <div className="dvs-report-heading">
          <div className="dvs-report-heading-title">
            <strong>
              {selectedBranch?.branchName?.toUpperCase() || "BRANCH"}
            </strong>
            <span> / DAILY VEHICLE STATUS REPORT</span>
          </div>

          <span className="dvs-report-date">{formatDate(date)}</span>
        </div>

        <div className="dvs-table-scroll">
          <table className="dvs-table dvs-individual-table">
            <thead>
              <tr>
                <th className="dvs-label-column">VEHICLE CATEGORY</th>

                {CATEGORIES.map((category) => (
                  <th key={category}>{category}</th>
                ))}

                <th className="dvs-total-head">TOTAL</th>
              </tr>
            </thead>

            <tbody>
              {loadingReport ? (
                <tr>
                  <td colSpan={7} className="dvs-message">
                    <FiRefreshCw className="dvs-spin" />
                    <span>Loading report...</span>
                  </td>
                </tr>
              ) : (
                <>
                  <tr>
                    <td className="dvs-row-label">OPENING VEHICLE COUNT (A)</td>

                    {calculatedDetails.map((item) =>
                      renderInput(item, "opening_count"),
                    )}

                    <td className="dvs-total-cell">
                      {totals.opening.toLocaleString("en-IN")}
                    </td>
                  </tr>

                  <tr>
                    <td className="dvs-row-label">INFLOW VEHICLE (B)</td>

                    {calculatedDetails.map((item) =>
                      renderInput(item, "inflow_count"),
                    )}

                    <td className="dvs-total-cell">
                      {totals.inflow.toLocaleString("en-IN")}
                    </td>
                  </tr>

                  <tr className="dvs-total-row">
                    <td className="dvs-row-label">TOTAL (C) = (A) + (B)</td>

                    {calculatedDetails.map((item) => (
                      <td key={item.vehicle_category}>
                        {item.total.toLocaleString("en-IN")}
                      </td>
                    ))}

                    <td className="dvs-total-cell">
                      {totals.total.toLocaleString("en-IN")}
                    </td>
                  </tr>

                  <tr className="dvs-delivered-row">
                    <td className="dvs-row-label">VEHICLE DELIVERED (D)</td>

                    {calculatedDetails.map((item) =>
                      renderInput(item, "delivered_count"),
                    )}

                    <td className="dvs-total-cell">
                      {totals.delivered.toLocaleString("en-IN")}
                    </td>
                  </tr>

                  <tr className="dvs-balance-row">
                    <td className="dvs-row-label">BALANCE VEHICLE (C) - (D)</td>

                    {calculatedDetails.map((item) => (
                      <td key={item.vehicle_category}>
                        {item.balance.toLocaleString("en-IN")}
                      </td>
                    ))}

                    <td className="dvs-total-cell">
                      {totals.balance.toLocaleString("en-IN")}
                    </td>
                  </tr>
                </>
              )}
            </tbody>
          </table>
        </div>

        <div className="dvs-card-footer">
          <span className="dvs-report-meta">
            {reportId ? `REPORT ID: ${reportId}` : "NEW REPORT — NOT SAVED"}
          </span>

          <span className={canEdit ? "dvs-editable" : "dvs-readonly"}>
            {canEdit ? "EDITABLE" : "VIEW ONLY"}
          </span>
        </div>
      </div>

      <div className="dvs-actions">
        <button
          type="button"
          className="dvs-button dvs-button-share"
          onClick={handleShareReport}
          disabled={!branchId || loadingReport || sharingReport}
        >
          <FiShare2 />
          <span>{sharingReport ? "Preparing..." : "Share Report"}</span>
        </button>
        <button
          type="button"
          className="dvs-button dvs-button-primary"
          onClick={handleSave}
          disabled={
            !canEdit || saving || loadingReport || loadingBranches || !branchId
          }
        >
          {saving ? <FiRefreshCw className="dvs-spin" /> : <FiSave />}

          <span>
            {saving ? "Saving..." : reportId ? "Update Report" : "Save Report"}
          </span>
        </button>
      </div>
    </div>
  );
}

function DailyVehicleStatus() {
  const { user } = useOutletContext();

  return user?.role === "admin" ? (
    <AdminConsolidatedReport />
  ) : (
    <BranchDailyVehicleStatus />
  );
}

export default DailyVehicleStatus;
