import { useEffect, useMemo, useState } from "react";
import { useOutletContext } from "react-router-dom";
import {
  FiRefreshCw,
  FiUsers,
  FiFilter,
  FiAlertCircle,
  FiX,
  FiCalendar,
  FiChevronDown,
  FiCheck,
  FiPhoneCall,
} from "react-icons/fi";

import api from "../services/api";
import "./TelecallerDashboard.css";

const initialFilters = {
  fromDate: "",
  toDate: "",
  branchIds: [],
};

const CALL_TYPES = [
  {
    key: "SERVICE",
    title: "Service Calls",
    className: "service",
  },
  {
    key: "WELCOME",
    title: "Welcome Calls",
    className: "welcome",
  },
  {
    key: "SA",
    title: "SA Calls",
    className: "sa",
  },
];

const formatNumber = (value) => Number(value || 0).toLocaleString("en-IN");

function TelecallerDashboard() {
  const { user } = useOutletContext();
  const isAdmin = user?.role === "admin";

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [filters, setFilters] = useState(initialFilters);
  const [appliedFilters, setAppliedFilters] = useState(initialFilters);

  const [branchDropdownOpen, setBranchDropdownOpen] = useState(false);

  // ----------------------------------------------
  // FETCH DASHBOARD
  // ----------------------------------------------

  const fetchDashboard = async (selectedFilters = initialFilters) => {
    try {
      setLoading(true);
      setError("");

      const params = new URLSearchParams();

      if (selectedFilters.fromDate && selectedFilters.toDate) {
        params.set("fromDate", selectedFilters.fromDate);
        params.set("toDate", selectedFilters.toDate);
      }

      if (selectedFilters.branchIds.length) {
        params.set("branchIds", selectedFilters.branchIds.join(","));
      }

      const query = params.toString();

      const response = await api.get(
        `/call-section/telecaller-dashboard${query ? `?${query}` : ""}`,
      );

      setData(response.data);
    } catch (err) {
      console.error("Branch status dashboard error:", err);

      setError(
        err.response?.data?.message || "Unable to load branch status dashboard",
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboard(initialFilters);
  }, []);

  const branches = data?.filters?.branches || [];
  const statusBreakdown = data?.statusBreakdown || [];

  // ----------------------------------------------
  // BRANCH FILTERS
  // ----------------------------------------------

  const handleBranchToggle = (branchId) => {
    setFilters((previous) => {
      const id = String(branchId);

      return {
        ...previous,
        branchIds: previous.branchIds.includes(id)
          ? previous.branchIds.filter((item) => item !== id)
          : [...previous.branchIds, id],
      };
    });
  };

  const handleSelectAllBranches = (checked) => {
    setFilters((previous) => ({
      ...previous,
      branchIds: checked ? branches.map((branch) => String(branch.id)) : [],
    }));
  };

  const handleDateChange = (field, value) => {
    setFilters((previous) => ({
      ...previous,
      [field]: value,
    }));
  };

  const selectedBranchNames = branches
    .filter((branch) => filters.branchIds.includes(String(branch.id)))
    .map((branch) => branch.branch_short || branch.branch_name);

  const allBranchesSelected =
    branches.length > 0 && filters.branchIds.length === branches.length;

  // ----------------------------------------------
  // APPLY / RESET / REFRESH
  // ----------------------------------------------

  const applyFilters = () => {
    if (
      (filters.fromDate && !filters.toDate) ||
      (!filters.fromDate && filters.toDate)
    ) {
      setError("Please select both From Date and To Date.");
      return;
    }

    if (filters.fromDate && filters.fromDate > filters.toDate) {
      setError("From Date cannot be after To Date.");
      return;
    }

    const selected = {
      ...filters,
      branchIds: [...filters.branchIds],
    };

    setAppliedFilters(selected);
    setBranchDropdownOpen(false);
    fetchDashboard(selected);
  };

  const resetFilters = () => {
    setFilters(initialFilters);
    setAppliedFilters(initialFilters);
    setBranchDropdownOpen(false);
    fetchDashboard(initialFilters);
  };

  const refreshDashboard = () => {
    fetchDashboard(appliedFilters);
  };

  const hasActiveFilters =
    Boolean(appliedFilters.fromDate) ||
    Boolean(appliedFilters.toDate) ||
    appliedFilters.branchIds.length > 0;

  // ----------------------------------------------
  // BUILD THREE TABLES
  // ----------------------------------------------

  const tables = useMemo(() => {
    const result = {};

    CALL_TYPES.forEach(({ key: callType }) => {
      const rows = statusBreakdown.filter((item) => item.callType === callType);

      const statusMap = new Map();
      const branchMap = new Map();

      // Status / substatus headings
      rows.forEach((item) => {
        const status = item.status || "No Status";
        const substatus = item.substatus || "No Substatus";

        if (!statusMap.has(status)) {
          statusMap.set(status, new Set());
        }

        statusMap.get(status).add(substatus);
      });

      const statusGroups = Array.from(statusMap.entries())
        .map(([status, substatuses]) => ({
          status,
          substatuses: Array.from(substatuses).sort((a, b) =>
            a.localeCompare(b),
          ),
        }))
        .sort((a, b) => a.status.localeCompare(b.status));

      // Branch rows
      rows.forEach((item) => {
        const branchId = Number(item.branchId);

        if (!branchId) return;

        if (!branchMap.has(branchId)) {
          branchMap.set(branchId, {
            branchId,
            branch: item.branchShort || item.branchName || "-",
            cells: {},
            total: 0,
          });
        }

        const branch = branchMap.get(branchId);

        const status = item.status || "No Status";
        const substatus = item.substatus || "No Substatus";
        const cellKey = `${status}|||${substatus}`;

        const count = Number(item.totalCalls) || 0;

        branch.cells[cellKey] = (branch.cells[cellKey] || 0) + count;

        branch.total += count;
      });

      const pivotRows = Array.from(branchMap.values()).sort(
        (a, b) => b.total - a.total,
      );

      // Grand totals
      const totals = {};
      let grandTotal = 0;

      pivotRows.forEach((branch) => {
        Object.entries(branch.cells).forEach(([key, count]) => {
          totals[key] = (totals[key] || 0) + count;
        });

        grandTotal += branch.total;
      });

      result[callType] = {
        statusGroups,
        pivotRows,
        totals,
        grandTotal,
        totalColumns: statusGroups.reduce(
          (total, group) => total + group.substatuses.length,
          0,
        ),
      };
    });

    return result;
  }, [statusBreakdown]);

  const overallTotal = CALL_TYPES.reduce(
    (total, type) => total + (tables[type.key]?.grandTotal || 0),
    0,
  );

  // ----------------------------------------------
  // RENDER ONE CALL TYPE TABLE
  // ----------------------------------------------

  const renderCallTable = (type) => {
    const table = tables[type.key];

    const { statusGroups, pivotRows, totals, grandTotal, totalColumns } = table;

    return (
      <section
        className={`rd-bs-panel rd-bs-panel-${type.className}`}
        key={type.key}
      >
        <div className="rd-bs-panel-header">
          <div className="rd-bs-panel-title">
            <div className="rd-bs-panel-icon">
              <FiPhoneCall />
            </div>

            <div>
              <strong>{type.title}</strong>
              <small>{pivotRows.length} Branches</small>
            </div>
          </div>

          <div className="rd-bs-panel-total">
            <span>Total Cases</span>
            <strong>{formatNumber(grandTotal)}</strong>
          </div>
        </div>

        <div className="rd-bs-table-container">
          {loading && !data ? (
            <div className="rd-bs-loading">
              <FiRefreshCw className="rd-bs-spin" />
              Loading {type.title.toLowerCase()}...
            </div>
          ) : (
            <table className="rd-bs-table">
              <thead>
                <tr>
                  <th rowSpan={2} className="rd-bs-sticky-branch">
                    Branch
                  </th>

                  {statusGroups.map((group) => (
                    <th
                      key={group.status}
                      colSpan={group.substatuses.length}
                      className="rd-bs-status-heading"
                    >
                      {group.status}
                    </th>
                  ))}

                  <th rowSpan={2} className="rd-bs-total-heading">
                    Total
                  </th>
                </tr>

                <tr>
                  {statusGroups.map((group) =>
                    group.substatuses.map((substatus) => (
                      <th
                        key={`${group.status}-${substatus}`}
                        className="rd-bs-substatus-heading"
                      >
                        {substatus}
                      </th>
                    )),
                  )}
                </tr>
              </thead>

              <tbody>
                {pivotRows.length ? (
                  <>
                    {pivotRows.map((branch) => (
                      <tr key={branch.branchId}>
                        <td className="rd-bs-sticky-branch rd-bs-branch-name">
                          {branch.branch}
                        </td>

                        {statusGroups.map((group) =>
                          group.substatuses.map((substatus) => {
                            const cellKey = `${group.status}|||${substatus}`;

                            return (
                              <td
                                key={`${branch.branchId}-${cellKey}`}
                                className="rd-bs-number"
                              >
                                {formatNumber(branch.cells[cellKey] || 0)}
                              </td>
                            );
                          }),
                        )}

                        <td className="rd-bs-row-total">
                          {formatNumber(branch.total)}
                        </td>
                      </tr>
                    ))}

                    <tr className="rd-bs-grand-total-row">
                      <td className="rd-bs-sticky-branch">GRAND TOTAL</td>

                      {statusGroups.map((group) =>
                        group.substatuses.map((substatus) => {
                          const cellKey = `${group.status}|||${substatus}`;

                          return (
                            <td
                              key={`grand-${cellKey}`}
                              className="rd-bs-number"
                            >
                              {formatNumber(totals[cellKey] || 0)}
                            </td>
                          );
                        }),
                      )}

                      <td className="rd-bs-row-total">
                        {formatNumber(grandTotal)}
                      </td>
                    </tr>
                  </>
                ) : (
                  <tr>
                    <td
                      colSpan={Math.max(totalColumns + 2, 2)}
                      className="rd-bs-empty"
                    >
                      <FiUsers />
                      No {type.title.toLowerCase()} records found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
        </div>

        <div className="rd-bs-panel-footer">
          <span>Showing {pivotRows.length} branches</span>
          <span>
            {hasActiveFilters ? "Filtered results" : "All branch records"}
          </span>
        </div>
      </section>
    );
  };

  // ----------------------------------------------
  // MAIN RENDER
  // ----------------------------------------------

  return (
    <div className="rd-bs-page">
      {/* HEADER */}
      <header className="rd-bs-header">
        <div className="rd-bs-heading">
          <div className="rd-bs-breadcrumb">
            DATA MANAGEMENT / BRANCH STATUS
          </div>

          <h2>Branch Status</h2>
          <p>Branch-wise call status analysis</p>
        </div>

        <div className="rd-bs-header-actions">
          <span className="rd-bs-record-count">
            {formatNumber(overallTotal)} Total Cases
          </span>

          <button
            type="button"
            className="rd-bs-refresh"
            onClick={refreshDashboard}
            disabled={loading}
          >
            <FiRefreshCw className={loading ? "rd-bs-spin" : ""} />
            Refresh
          </button>
        </div>
      </header>

      {/* ERROR */}
      {error && (
        <div className="rd-bs-alert">
          <FiAlertCircle />
          <span>{error}</span>

          <button
            type="button"
            onClick={() => setError("")}
            aria-label="Close error"
          >
            <FiX />
          </button>
        </div>
      )}

      {/* SUMMARY CARDS */}
      <section className="rd-bs-summary">
        {CALL_TYPES.map((type) => (
          <div
            key={type.key}
            className={`rd-bs-stat rd-bs-stat-${type.className}`}
          >
            <div className="rd-bs-stat-icon">
              <FiPhoneCall />
            </div>

            <div className="rd-bs-stat-info">
              <span>{type.title}</span>
              <strong>{formatNumber(tables[type.key]?.grandTotal || 0)}</strong>
            </div>
          </div>
        ))}

        <div className="rd-bs-stat rd-bs-stat-total">
          <div className="rd-bs-stat-icon">
            <FiUsers />
          </div>

          <div className="rd-bs-stat-info">
            <span>All Call Types</span>
            <strong>{formatNumber(overallTotal)}</strong>
          </div>
        </div>
      </section>

      {/* MAIN WORKSPACE */}
      <section className="rd-bs-workspace">
        {/* TOOLBAR */}
        <div className="rd-bs-toolbar">
          <div className="rd-bs-toolbar-title">
            <FiUsers />
            <strong>Branch Performance</strong>
            <span>{branches.length} Available Branches</span>
          </div>

          <div className="rd-bs-toolbar-right">
            {/* DATE FILTERS */}
            <div className="rd-bs-date-filter">
              <div className="rd-bs-date-field">
                <label>
                  <FiCalendar />
                  From Date
                </label>

                <input
                  type="date"
                  value={filters.fromDate}
                  max={filters.toDate || undefined}
                  onChange={(e) => handleDateChange("fromDate", e.target.value)}
                />
              </div>

              <div className="rd-bs-date-field">
                <label>
                  <FiCalendar />
                  To Date
                </label>

                <input
                  type="date"
                  value={filters.toDate}
                  min={filters.fromDate || undefined}
                  onChange={(e) => handleDateChange("toDate", e.target.value)}
                />
              </div>
            </div>

            {/* ADMIN BRANCH FILTER */}
            {isAdmin && (
              <div className="rd-bs-branch-filter">
                <button
                  type="button"
                  className={`rd-bs-branch-trigger ${
                    branchDropdownOpen ? "active" : ""
                  }`}
                  onClick={() => setBranchDropdownOpen((previous) => !previous)}
                >
                  <FiFilter />

                  <span>
                    {filters.branchIds.length
                      ? `${filters.branchIds.length} Branches`
                      : "All Branches"}
                  </span>

                  <FiChevronDown
                    className={branchDropdownOpen ? "rotated" : ""}
                  />
                </button>

                {branchDropdownOpen && (
                  <div className="rd-bs-dropdown">
                    <label className="rd-bs-option rd-bs-select-all">
                      <input
                        type="checkbox"
                        checked={allBranchesSelected}
                        onChange={(e) =>
                          handleSelectAllBranches(e.target.checked)
                        }
                      />
                      <span>Select All Branches</span>
                    </label>

                    <div className="rd-bs-options-list">
                      {branches.map((branch) => (
                        <label key={branch.id} className="rd-bs-option">
                          <input
                            type="checkbox"
                            checked={filters.branchIds.includes(
                              String(branch.id),
                            )}
                            onChange={() => handleBranchToggle(branch.id)}
                          />

                          <span>
                            {branch.branch_name}
                            <small>{branch.branch_short}</small>
                          </span>

                          {filters.branchIds.includes(String(branch.id)) && (
                            <FiCheck className="rd-bs-checked" />
                          )}
                        </label>
                      ))}

                      {!branches.length && (
                        <div className="rd-bs-no-branches">
                          No active branches found
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              className="rd-bs-apply"
              onClick={applyFilters}
              disabled={loading}
            >
              <FiFilter />
              Apply
            </button>

            <button
              type="button"
              className="rd-bs-reset"
              onClick={resetFilters}
              disabled={loading}
            >
              <FiRefreshCw />
              Reset
            </button>
          </div>
        </div>

        {/* SELECTED BRANCHES */}
        {filters.branchIds.length > 0 && (
          <div className="rd-bs-selected">
            <span>FILTERED BRANCHES</span>

            {selectedBranchNames.map((name) => (
              <span className="rd-bs-selected-chip" key={name}>
                {name}
              </span>
            ))}
          </div>
        )}

        {/* THREE TABLES */}
        <div className="rd-bs-tables">{CALL_TYPES.map(renderCallTable)}</div>
      </section>
    </div>
  );
}

export default TelecallerDashboard;
