import { useEffect, useMemo, useState } from "react";
import { useOutletContext } from "react-router-dom";
import {
  FiRefreshCw,
  FiAlertCircle,
  FiFilter,
  FiX,
  FiCalendar,
  FiUsers,
} from "react-icons/fi";

import api from "../services/api";
import "./TelecallerDashboard.css";

const initialFilters = {
  fromDate: "",
  toDate: "",
  branchIds: [],
};

const CALL_TYPES = [
  { key: "SERVICE", title: "Service Calls" },
  { key: "WELCOME", title: "Welcome Calls" },
  { key: "SA", title: "SA Calls" },
];

function TelecallerDashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [filters, setFilters] = useState(initialFilters);
  const [appliedFilters, setAppliedFilters] = useState(initialFilters);

  const [branchDropdownOpen, setBranchDropdownOpen] = useState(false);

  const { user } = useOutletContext();
  const isAdmin = user?.role === "admin";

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
      console.error("Telecaller dashboard error:", err);

      setError(
        err.response?.data?.message || "Unable to load telecaller dashboard",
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
  // BRANCH SELECTION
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

  // ----------------------------------------------
  // APPLY FILTERS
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

  // ----------------------------------------------
  // BUILD EACH CALL TYPE TABLE
  // ----------------------------------------------

  const tables = useMemo(() => {
    const result = {};

    CALL_TYPES.forEach(({ key: callType }) => {
      const rows = statusBreakdown.filter((item) => item.callType === callType);

      const statusMap = new Map();
      const branchMap = new Map();

      // Build status/substatus headings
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

      // Build branch rows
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

  const hasActiveFilters =
    appliedFilters.fromDate ||
    appliedFilters.toDate ||
    appliedFilters.branchIds.length > 0;

  const allBranchesSelected =
    branches.length > 0 && filters.branchIds.length === branches.length;

  // ----------------------------------------------
  // RENDER ONE TABLE
  // ----------------------------------------------

  const renderCallTable = ({ key, title }) => {
    const table = tables[key];

    const { statusGroups, pivotRows, totals, grandTotal, totalColumns } = table;

    return (
      <section className="rd-ts-workspace" key={key}>
        <div className="rd-ts-workspace-header">
          <div className="rd-ts-workspace-title">
            <FiUsers />
            <strong>{title}</strong>
            <span>{pivotRows.length} Branches</span>
          </div>

          <div className="rd-ts-workspace-total">
            <span>Total {title}</span>
            <strong>{grandTotal.toLocaleString("en-IN")}</strong>
          </div>
        </div>

        <div className="rd-ts-table-container">
          {loading && !data ? (
            <div className="rd-ts-loading">
              <FiRefreshCw className="rd-ts-spin" />
              Loading dashboard...
            </div>
          ) : (
            <table className="rd-ts-table">
              <thead>
                <tr>
                  <th rowSpan={2} className="rd-ts-sticky-name">
                    Branch
                  </th>

                  {statusGroups.map((group) => (
                    <th
                      key={group.status}
                      colSpan={group.substatuses.length}
                      className="rd-ts-status-heading"
                    >
                      {group.status}
                    </th>
                  ))}

                  <th rowSpan={2} className="rd-ts-total-heading">
                    Total
                  </th>
                </tr>

                <tr>
                  {statusGroups.map((group) =>
                    group.substatuses.map((substatus) => (
                      <th
                        key={`${group.status}-${substatus}`}
                        className="rd-ts-substatus-heading"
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
                        <td className="rd-ts-sticky-name rd-ts-branch-name">
                          {branch.branch}
                        </td>

                        {statusGroups.map((group) =>
                          group.substatuses.map((substatus) => {
                            const cellKey = `${group.status}|||${substatus}`;

                            return (
                              <td
                                key={`${branch.branchId}-${cellKey}`}
                                className="rd-ts-pivot-number"
                              >
                                {branch.cells[cellKey] || 0}
                              </td>
                            );
                          }),
                        )}

                        <td className="rd-ts-row-total">{branch.total}</td>
                      </tr>
                    ))}

                    <tr className="rd-ts-grand-total-row">
                      <td className="rd-ts-sticky-name">GRAND TOTAL</td>

                      {statusGroups.map((group) =>
                        group.substatuses.map((substatus) => {
                          const cellKey = `${group.status}|||${substatus}`;

                          return (
                            <td
                              key={`grand-${cellKey}`}
                              className="rd-ts-pivot-number"
                            >
                              {totals[cellKey] || 0}
                            </td>
                          );
                        }),
                      )}

                      <td className="rd-ts-row-total">{grandTotal}</td>
                    </tr>
                  </>
                ) : (
                  <tr>
                    <td colSpan={totalColumns + 2} className="rd-ts-empty">
                      <FiUsers />
                      No {title.toLowerCase()} records found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
        </div>

        <div className="rd-ts-footer">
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
    <div className="rd-kit-telecaller-status-page">
      {/* HEADER */}
      <div className="rd-ts-header">
        <div className="rd-ts-heading">
          <div className="rd-ts-heading-icon">
            <FiCalendar />
          </div>

          <div>
            <h2>Branch Status</h2>
            <p>Branch-wise call status analysis</p>
          </div>
        </div>

        <button
          type="button"
          className="rd-ts-refresh"
          onClick={refreshDashboard}
          disabled={loading}
          title="Refresh dashboard"
        >
          <FiRefreshCw className={loading ? "rd-ts-spin" : ""} />
          <span>Refresh</span>
        </button>
      </div>

      {/* ERROR */}
      {error && (
        <div className="rd-ts-alert">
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

      {/* FILTER CARD */}
      <div className="rd-ts-filter-card">
        <div className="rd-ts-filter-heading">
          <div>
            <FiFilter />
            <strong>Filters</strong>
          </div>

          {hasActiveFilters && (
            <span className="rd-ts-filter-active">Filters Applied</span>
          )}
        </div>

        <div className="rd-ts-filter-row">
          {/* FROM DATE */}
          <div className="rd-ts-filter-field rd-ts-date-field">
            <label>From Date</label>
            <input
              type="date"
              value={filters.fromDate}
              max={filters.toDate || undefined}
              onChange={(e) => handleDateChange("fromDate", e.target.value)}
            />
          </div>

          {/* TO DATE */}
          <div className="rd-ts-filter-field rd-ts-date-field">
            <label>To Date</label>
            <input
              type="date"
              value={filters.toDate}
              min={filters.fromDate || undefined}
              onChange={(e) => handleDateChange("toDate", e.target.value)}
            />
          </div>

          {/* BRANCH DROPDOWN */}
          {isAdmin && (
            <div className="rd-ts-filter-field rd-ts-branch-field">
              <label>Branches</label>

              <div className="rd-ts-dropdown-container">
                <button
                  type="button"
                  className="rd-ts-dropdown-trigger"
                  onClick={() => setBranchDropdownOpen((previous) => !previous)}
                >
                  <span>
                    {filters.branchIds.length === 0
                      ? "All Branches"
                      : `${filters.branchIds.length} Selected`}
                  </span>

                  <span className="rd-ts-dropdown-arrow">
                    {branchDropdownOpen ? "▴" : "▾"}
                  </span>
                </button>

                {branchDropdownOpen && (
                  <div className="rd-ts-dropdown-menu">
                    <label className="rd-ts-branch-option rd-ts-select-all">
                      <input
                        type="checkbox"
                        checked={allBranchesSelected}
                        onChange={(e) =>
                          handleSelectAllBranches(e.target.checked)
                        }
                      />
                      <span>Select All</span>
                    </label>

                    <div className="rd-ts-branch-options">
                      {branches.map((branch) => (
                        <label key={branch.id} className="rd-ts-branch-option">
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
                        </label>
                      ))}

                      {!branches.length && (
                        <div className="rd-ts-no-branches">
                          No branches available
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <small className="rd-ts-selected-text">
                {filters.branchIds.length
                  ? selectedBranchNames.join(", ")
                  : "Showing all branches"}
              </small>
            </div>
          )}

          {/* BUTTONS */}
          <div className="rd-ts-filter-buttons">
            <button
              type="button"
              className="rd-ts-apply-btn"
              onClick={applyFilters}
              disabled={loading}
            >
              <FiFilter />
              Apply
            </button>

            <button
              type="button"
              className="rd-ts-reset-btn"
              onClick={resetFilters}
              disabled={loading}
            >
              <FiRefreshCw />
              Reset
            </button>
          </div>
        </div>
      </div>

      {/* THREE CALL TYPE TABLES */}
      <div className="rd-ts-tables-list">{CALL_TYPES.map(renderCallTable)}</div>
    </div>
  );
}

export default TelecallerDashboard;
