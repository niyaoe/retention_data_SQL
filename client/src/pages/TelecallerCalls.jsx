import { useCallback, useEffect, useState } from "react";
import { useOutletContext } from "react-router-dom";
import {
  FiRefreshCw,
  FiUsers,
  FiFilter,
  FiPhoneCall,
  FiAlertCircle,
  FiX,
  FiUserPlus,
  FiCalendar,
  FiChevronDown,
  FiCheck,
} from "react-icons/fi";

import api from "../services/api";
import "./TelecallerCalls.css";

const getTodayDate = () => {
  const date = new Date();
  const localDate = new Date(
    date.getTime() - date.getTimezoneOffset() * 60000
  );

  return localDate.toISOString().slice(0, 10);
};

const formatNumber = (value) =>
  Number(value || 0).toLocaleString("en-IN");

const INITIAL_TOTALS = {
  selectedFreshCalls: 0,
  selectedTotalCalls: 0,
  serviceCalls: 0,
  welcomeCalls: 0,
  saCalls: 0,
};

function TelecallerCalls() {
  const { user } = useOutletContext();

  const isAdmin = user?.role === "admin";
  const isManager = user?.role === "manager";

  const [selectedUserId, setSelectedUserId] = useState("");
  const [managerUsers, setManagerUsers] = useState([]);

  const [data, setData] = useState([]);
  const [totals, setTotals] = useState(INITIAL_TOTALS);

  const [fromDate, setFromDate] = useState(getTodayDate);
  const [toDate, setToDate] = useState(getTodayDate);

  const [branches, setBranches] = useState([]);
  const [branchIds, setBranchIds] = useState([]);
  const [dropdownOpen, setDropdownOpen] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchData = useCallback(
    async (
      selectedBranches = branchIds,
      selectedFromDate = fromDate,
      selectedToDate = toDate,
      selectedUser = selectedUserId
    ) => {
      if (!selectedFromDate || !selectedToDate) {
        setError("Please select both dates.");
        return;
      }

      if (selectedFromDate > selectedToDate) {
        setError("From date cannot be after To date.");
        return;
      }

      setLoading(true);
      setError("");

      try {
        const params = new URLSearchParams();

        params.set("fromDate", selectedFromDate);
        params.set("toDate", selectedToDate);

        if (isManager && selectedUser) {
          params.set("userId", selectedUser);
        }

        if (isAdmin && selectedBranches.length) {
          params.set("branchIds", selectedBranches.join(","));
        }

        const response = await api.get(
          `/telecaller-calls?${params.toString()}`
        );

        setData(response.data.telecallers || []);

        setTotals({
          selectedFreshCalls:
            Number(response.data.totals?.selectedFreshCalls) || 0,
          selectedTotalCalls:
            Number(response.data.totals?.selectedTotalCalls) || 0,
          serviceCalls:
            Number(response.data.totals?.serviceCalls) || 0,
          welcomeCalls:
            Number(response.data.totals?.welcomeCalls) || 0,
          saCalls:
            Number(response.data.totals?.saCalls) || 0,
        });

        setBranches(response.data.branches || []);
        setManagerUsers(response.data.users || []);
      } catch (err) {
        console.error("Telecaller performance error:", err);

        setError(
          err.response?.data?.message ||
            "Unable to load telecaller performance."
        );
      } finally {
        setLoading(false);
      }
    },
    [branchIds, fromDate, toDate, selectedUserId, isAdmin, isManager]
  );

  useEffect(() => {
    fetchData([], getTodayDate(), getTodayDate(), "");
    // Initial dashboard load only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleBranch = (id) => {
    const branchId = String(id);

    setBranchIds((previous) =>
      previous.includes(branchId)
        ? previous.filter((item) => item !== branchId)
        : [...previous, branchId]
    );
  };

  const selectAll = () => {
    setBranchIds(
      branchIds.length === branches.length
        ? []
        : branches.map((branch) => String(branch.id))
    );
  };

  const applyFilters = () => {
    setDropdownOpen(false);
    fetchData(branchIds, fromDate, toDate, selectedUserId);
  };

  const resetFilters = () => {
    const today = getTodayDate();

    setBranchIds([]);
    setSelectedUserId("");
    setFromDate(today);
    setToDate(today);
    setDropdownOpen(false);

    fetchData([], today, today, "");
  };

  const refreshDashboard = () => {
    fetchData(branchIds, fromDate, toDate, selectedUserId);
  };

  const allBranchesSelected =
    branches.length > 0 && branchIds.length === branches.length;

  const selectedBranchNames = branches
    .filter((branch) => branchIds.includes(String(branch.id)))
    .map((branch) => branch.branchShort || branch.branchName);

  const summaryCards = [
    {
      title: "Total Calls",
      value: totals.selectedTotalCalls,
      icon: <FiPhoneCall />,
      type: "total",
    },
    {
      title: "Service Calls",
      value: totals.serviceCalls,
      icon: <FiPhoneCall />,
      type: "service",
    },
    {
      title: "Welcome Calls",
      value: totals.welcomeCalls,
      icon: <FiPhoneCall />,
      type: "welcome",
    },
    {
      title: "SA Calls",
      value: totals.saCalls,
      icon: <FiPhoneCall />,
      type: "sa",
    },
    {
      title: "Fresh Calls",
      value: totals.selectedFreshCalls,
      icon: <FiUserPlus />,
      type: "fresh",
    },
  ];

  return (
    <div className="rd-tc-page">
      {/* HEADER */}
      <header className="rd-tc-header">
        <div className="rd-tc-heading">
          <div className="rd-tc-breadcrumb">
            DATA MANAGEMENT / TELECALLER PERFORMANCE
          </div>

          <h2>Telecaller Performance</h2>
          <p>Individual call productivity summary</p>
        </div>

        <div className="rd-tc-header-actions">
          <span className="rd-tc-record-count">
            {formatNumber(data.length)} Telecallers
          </span>

          <button
            type="button"
            className="rd-tc-refresh"
            onClick={refreshDashboard}
            disabled={loading}
          >
            <FiRefreshCw
              className={loading ? "rd-tc-spin" : ""}
            />
            Refresh
          </button>
        </div>
      </header>

      {/* ERROR */}
      {error && (
        <div className="rd-tc-alert">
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

      {/* SUMMARY */}
      <section className="rd-tc-summary">
        {summaryCards.map((card) => (
          <div
            key={card.type}
            className={`rd-tc-stat rd-tc-stat-${card.type}`}
          >
            <div className="rd-tc-stat-icon">
              {card.icon}
            </div>

            <div className="rd-tc-stat-info">
              <span>{card.title}</span>
              <strong>{formatNumber(card.value)}</strong>
            </div>
          </div>
        ))}
      </section>

      {/* MAIN WORKSPACE */}
      <section className="rd-tc-workspace">
        {/* TOOLBAR */}
        <div className="rd-tc-toolbar">
          <div className="rd-tc-toolbar-title">
            <FiUsers />
            <strong>Call Summary</strong>
            <span>{formatNumber(data.length)} Telecallers</span>
          </div>

          <div className="rd-tc-toolbar-right">
            {/* DATE FILTERS */}
            <div className="rd-tc-date-filter">
              <div className="rd-tc-date-field">
                <label>
                  <FiCalendar />
                  From Date
                </label>

                <input
                  type="date"
                  value={fromDate}
                  max={toDate || undefined}
                  onChange={(e) => setFromDate(e.target.value)}
                />
              </div>

              <div className="rd-tc-date-field">
                <label>
                  <FiCalendar />
                  To Date
                </label>

                <input
                  type="date"
                  value={toDate}
                  min={fromDate || undefined}
                  onChange={(e) => setToDate(e.target.value)}
                />
              </div>
            </div>

            {/* MANAGER USER FILTER */}
            {isManager && (
              <div className="rd-tc-select-wrap">
                <select
                  value={selectedUserId}
                  onChange={(e) =>
                    setSelectedUserId(e.target.value)
                  }
                  aria-label="Filter by telecaller"
                >
                  <option value="">All My Telecallers</option>

                  {managerUsers.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.fullName}
                      {item.branchShort
                        ? ` (${item.branchShort})`
                        : item.branchName
                          ? ` (${item.branchName})`
                          : ""}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* ADMIN BRANCH FILTER */}
            {isAdmin && (
              <div className="rd-tc-branch-filter">
                <button
                  type="button"
                  className={`rd-tc-branch-trigger ${
                    dropdownOpen ? "active" : ""
                  }`}
                  onClick={() =>
                    setDropdownOpen((previous) => !previous)
                  }
                  aria-expanded={dropdownOpen}
                >
                  <FiFilter />

                  <span>
                    {branchIds.length
                      ? `${branchIds.length} Branches`
                      : "All Branches"}
                  </span>

                  <FiChevronDown
                    className={dropdownOpen ? "rotated" : ""}
                  />
                </button>

                {dropdownOpen && (
                  <>
                    <button
                      type="button"
                      className="rd-tc-dropdown-backdrop"
                      aria-label="Close branch filter"
                      onClick={() => setDropdownOpen(false)}
                    />

                    <div className="rd-tc-dropdown">
                      <label className="rd-tc-option select-all">
                        <input
                          type="checkbox"
                          checked={allBranchesSelected}
                          onChange={selectAll}
                        />

                        <span>Select All Branches</span>
                      </label>

                      <div className="rd-tc-options-list">
                        {branches.map((branch) => (
                          <label
                            key={branch.id}
                            className="rd-tc-option"
                          >
                            <input
                              type="checkbox"
                              checked={branchIds.includes(
                                String(branch.id)
                              )}
                              onChange={() =>
                                toggleBranch(branch.id)
                              }
                            />

                            <span>
                              {branch.branchName ||
                                branch.branch_name}

                              <small>
                                {branch.branchShort ||
                                  branch.branch_short}
                              </small>
                            </span>

                            {branchIds.includes(
                              String(branch.id)
                            ) && (
                              <FiCheck className="rd-tc-checked" />
                            )}
                          </label>
                        ))}

                        {!branches.length && (
                          <div className="rd-tc-no-branches">
                            No active branches found
                          </div>
                        )}
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            <button
              type="button"
              className="rd-tc-apply"
              onClick={applyFilters}
              disabled={loading}
            >
              <FiFilter />
              Apply
            </button>

            <button
              type="button"
              className="rd-tc-reset"
              onClick={resetFilters}
              disabled={loading}
            >
              <FiRefreshCw />
              Reset
            </button>
          </div>
        </div>

        {/* SELECTED BRANCHES */}
        {branchIds.length > 0 && (
          <div className="rd-tc-selected">
            <span>FILTERED BRANCHES</span>

            {selectedBranchNames.map((name) => (
              <span className="rd-tc-selected-chip" key={name}>
                {name}
              </span>
            ))}
          </div>
        )}

        {/* TABLE */}
        <div className="rd-tc-table-container">
          <table className="rd-tc-table">
            <thead>
              <tr>
                <th className="number-col">#</th>
                <th>Telecaller</th>
                <th>Branch</th>
                <th>Total Calls</th>
                <th>Service Calls</th>
                <th>Welcome Calls</th>
                <th>SA Calls</th>
                <th>Fresh Calls</th>
              </tr>
            </thead>

            <tbody>
              {loading && !data.length ? (
                <tr>
                  <td colSpan={8} className="rd-tc-empty">
                    <FiRefreshCw className="rd-tc-spin" />
                    Loading telecaller performance...
                  </td>
                </tr>
              ) : data.length ? (
                data.map((caller, index) => (
                  <tr key={caller.userId}>
                    <td className="number-col">
                      {index + 1}
                    </td>

                    <td className="rd-tc-user">
                      <strong>{caller.telecaller}</strong>
                      <small>{caller.username}</small>
                    </td>

                    <td>
                      <span className="rd-tc-branch">
                        {caller.branchShort ||
                          caller.branchName ||
                          "—"}
                      </span>
                    </td>

                    <td className="rd-tc-number total">
                      {formatNumber(caller.selectedTotalCalls)}
                    </td>

                    <td className="rd-tc-number service">
                      {formatNumber(caller.serviceCalls)}
                    </td>

                    <td className="rd-tc-number welcome">
                      {formatNumber(caller.welcomeCalls)}
                    </td>

                    <td className="rd-tc-number sa">
                      {formatNumber(caller.saCalls)}
                    </td>

                    <td className="rd-tc-number fresh">
                      {formatNumber(caller.selectedFreshCalls)}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={8} className="rd-tc-empty">
                    <FiUsers />
                    No telecaller records found.
                  </td>
                </tr>
              )}
            </tbody>

            {data.length > 0 && (
              <tfoot>
                <tr className="rd-tc-grand-total">
                  <td colSpan={3}>GRAND TOTAL</td>

                  <td>{formatNumber(totals.selectedTotalCalls)}</td>
                  <td>{formatNumber(totals.serviceCalls)}</td>
                  <td>{formatNumber(totals.welcomeCalls)}</td>
                  <td>{formatNumber(totals.saCalls)}</td>
                  <td>{formatNumber(totals.selectedFreshCalls)}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        {/* FOOTER */}
        <footer className="rd-tc-footer">
          <span>
            Showing {formatNumber(data.length)} telecallers
          </span>

          <span>
            Sorted by total calls
          </span>
        </footer>
      </section>
    </div>
  );
}

export default TelecallerCalls;