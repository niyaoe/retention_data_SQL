import { useEffect, useState } from "react";
import { useOutletContext } from "react-router-dom";
import {
  FiRefreshCw,
  FiUsers,
  FiFilter,
  FiPhoneCall,
  FiAlertCircle,
  FiX,
  FiCalendar,
  FiUserPlus,
} from "react-icons/fi";

import api from "../services/api";
import "./TelecallerCalls.css";

const getTodayDate = () => {
  const date = new Date();
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000);

  return localDate.toISOString().slice(0, 10);
};

function TelecallerCalls() {
  const { user } = useOutletContext();
  const isAdmin = user?.role === "admin";
  const isManager = user?.role === "manager";

  const [selectedUserId, setSelectedUserId] = useState("");
  const [managerUsers, setManagerUsers] = useState([]);

  const [data, setData] = useState([]);

  const [totals, setTotals] = useState({
    selectedFreshCalls: 0,
    selectedTotalCalls: 0,
    totalCalls: 0,
  });

  const [fromDate, setFromDate] = useState(getTodayDate);
  const [toDate, setToDate] = useState(getTodayDate);

  const [branches, setBranches] = useState([]);
  const [branchIds, setBranchIds] = useState([]);
  const [dropdownOpen, setDropdownOpen] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchData = async (
    selectedBranches = branchIds,
    selectedFromDate = fromDate,
    selectedToDate = toDate,
    selectedUser = selectedUserId,
  ) => {
    try {
      if (!selectedFromDate || !selectedToDate) {
        setError("Please select both dates");
        return;
      }

      if (selectedFromDate > selectedToDate) {
        setError("From date cannot be after To date");
        return;
      }

      setLoading(true);
      setError("");

      const params = new URLSearchParams();

      params.set("fromDate", selectedFromDate);
      params.set("toDate", selectedToDate);

      if (isManager && selectedUser) {
        params.set("userId", selectedUser);
      }

      if (selectedBranches.length) {
        params.set("branchIds", selectedBranches.join(","));
      }

      const response = await api.get(`/telecaller-calls?${params.toString()}`);

      setData(response.data.telecallers || []);

      setTotals({
        selectedFreshCalls:
          Number(response.data.totals?.selectedFreshCalls) || 0,
        selectedTotalCalls:
          Number(response.data.totals?.selectedTotalCalls) || 0,
        totalCalls: Number(response.data.totals?.totalCalls) || 0,
      });

      setBranches(response.data.branches || []);
      setManagerUsers(response.data.users || []);
    } catch (err) {
      console.error(err);

      setError(
        err.response?.data?.message || "Unable to load telecaller performance",
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData([], fromDate, toDate);
  }, []);

  const toggleBranch = (id) => {
    setBranchIds((previous) =>
      previous.includes(String(id))
        ? previous.filter((item) => item !== String(id))
        : [...previous, String(id)],
    );
  };

  const selectAll = () => {
    setBranchIds(
      branchIds.length === branches.length
        ? []
        : branches.map((branch) => String(branch.id)),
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

  return (
    <div className="rd-kit-telecaller-page">
      {/* HEADER */}
      <div className="rd-tpc-header">
        <div className="rd-tpc-heading">
          <div className="rd-tpc-heading-icon">
            <FiPhoneCall />
          </div>

          <div>
            <h2>Telecaller Performance</h2>
            <p>Individual call productivity summary</p>
          </div>
        </div>

        <button
          type="button"
          className="rd-tpc-refresh"
          onClick={refreshDashboard}
          disabled={loading}
          title="Refresh dashboard"
        >
          <FiRefreshCw className={loading ? "rd-tpc-spin" : ""} />
          <span>Refresh</span>
        </button>
      </div>

      {/* ERROR */}
      {error && (
        <div className="rd-tpc-alert">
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
      <div className="rd-tpc-summary">
        <div className="rd-tpc-stat fresh">
          <div className="rd-tpc-stat-icon">
            <FiUserPlus />
          </div>

          <div className="rd-tpc-stat-info">
            <span>Fresh Calls</span>
            <strong>{totals.selectedFreshCalls}</strong>
          </div>
        </div>

        <div className="rd-tpc-stat today">
          <div className="rd-tpc-stat-icon">
            <FiPhoneCall />
          </div>

          <div className="rd-tpc-stat-info">
            <span>Total Call Activities</span>
            <strong>{totals.selectedTotalCalls}</strong>
          </div>
        </div>

        <div className="rd-tpc-stat total">
          <div className="rd-tpc-stat-icon">
            <FiUsers />
          </div>

          <div className="rd-tpc-stat-info">
            <span>All-Time Calls</span>
            <strong>{totals.totalCalls}</strong>
          </div>
        </div>
      </div>

      {/* MAIN WORKSPACE */}
      <div className="rd-tpc-workspace">
        {/* TOOLBAR */}
        <div className="rd-tpc-toolbar">
          <div className="rd-tpc-toolbar-title">
            <FiUsers />
            <strong>Telecaller Call Summary</strong>
            <span>{data.length} Telecallers</span>
          </div>

          <div className="rd-tpc-toolbar-right">
            <div className="rd-tpc-date-filter">
              <div className="rd-tpc-date-field">
                <label>From Date</label>
                <input
                  type="date"
                  value={fromDate}
                  max={toDate || undefined}
                  onChange={(e) => setFromDate(e.target.value)}
                />
              </div>

              <div className="rd-tpc-date-field">
                <label>To Date</label>
                <input
                  type="date"
                  value={toDate}
                  min={fromDate || undefined}
                  onChange={(e) => setToDate(e.target.value)}
                />
              </div>
            </div>
            {isManager && (
              <div className="rd-tpc-user-filter">
                <select
                  value={selectedUserId}
                  onChange={(e) => setSelectedUserId(e.target.value)}
                  aria-label="Filter by telecaller"
                >
                  <option value="">All My Telecallers</option>

                  {managerUsers.map((user) => (
                    <option key={user.id} value={user.id}>
                      {user.fullName}
                      {user.branchShort
                        ? ` (${user.branchShort})`
                        : user.branchName
                          ? ` (${user.branchName})`
                          : ""}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {isAdmin && (
              <>
                <div className="rd-tpc-branch-filter">
                  <button
                    type="button"
                    className="rd-tpc-branch-trigger"
                    onClick={() => setDropdownOpen((previous) => !previous)}
                  >
                    <FiFilter />

                    <span>
                      {branchIds.length
                        ? `${branchIds.length} Branches Selected`
                        : "All Branches"}
                    </span>

                    <span className="rd-tpc-arrow">
                      {dropdownOpen ? "▴" : "▾"}
                    </span>
                  </button>

                  {dropdownOpen && (
                    <div className="rd-tpc-dropdown">
                      <label className="rd-tpc-option select-all">
                        <input
                          type="checkbox"
                          checked={allBranchesSelected}
                          onChange={selectAll}
                        />
                        <span>Select All Branches</span>
                      </label>

                      <div className="rd-tpc-options-list">
                        {branches.map((branch) => (
                          <label key={branch.id} className="rd-tpc-option">
                            <input
                              type="checkbox"
                              checked={branchIds.includes(String(branch.id))}
                              onChange={() => toggleBranch(branch.id)}
                            />

                            <span>
                              {branch.branchName || branch.branch_name}
                              <small>
                                {branch.branchShort || branch.branch_short}
                              </small>
                            </span>
                          </label>
                        ))}

                        {!branches.length && (
                          <div className="rd-tpc-no-branches">
                            No active branches found
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}

            <button
              type="button"
              className="rd-tpc-apply"
              onClick={applyFilters}
              disabled={loading}
            >
              <FiFilter />
              Apply
            </button>

            <button
              type="button"
              className="rd-tpc-reset"
              onClick={resetFilters}
              disabled={loading}
            >
              <FiRefreshCw />
              Reset
            </button>
          </div>
        </div>

        {branchIds.length > 0 && (
          <div className="rd-tpc-selected-branches">
            Showing: {selectedBranchNames.join(", ")}
          </div>
        )}

        {/* TABLE */}
        <div className="rd-tpc-table-container">
          <table className="rd-tpc-table">
            <thead>
              <tr>
                <th className="number-col">#</th>
                <th>Telecaller</th>
                <th>Branch</th>
                <th>Fresh Calls</th>
                <th>Call Activities</th>
                <th>All-Time Calls</th>
              </tr>
            </thead>

            <tbody>
              {loading && !data.length ? (
                <tr>
                  <td colSpan={6} className="rd-tpc-empty">
                    <FiRefreshCw className="rd-tpc-spin" />
                    Loading telecaller performance...
                  </td>
                </tr>
              ) : data.length ? (
                data.map((caller, index) => (
                  <tr key={caller.userId}>
                    <td className="number-col">{index + 1}</td>

                    <td className="rd-tpc-user">
                      <strong>{caller.telecaller}</strong>
                      <small>{caller.username}</small>
                    </td>

                    <td>
                      <span className="rd-tpc-branch">
                        {caller.branchShort || caller.branchName || "—"}
                      </span>
                    </td>

                    <td className="rd-tpc-number">
                      {caller.selectedFreshCalls}
                    </td>

                    <td className="rd-tpc-number">
                      {caller.selectedTotalCalls}
                    </td>

                    <td className="rd-tpc-number rd-tpc-total">
                      {caller.totalCalls}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={6} className="rd-tpc-empty">
                    <FiUsers />
                    No telecaller records found.
                  </td>
                </tr>
              )}
            </tbody>

            {data.length > 0 && (
              <tfoot>
                <tr className="rd-tpc-grand-total">
                  <td colSpan={3}>GRAND TOTAL</td>
                  <td>{totals.selectedFreshCalls}</td>
                  <td>{totals.selectedTotalCalls}</td>
                  <td>{totals.totalCalls}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        {/* FOOTER */}
        <div className="rd-tpc-footer">
          <span>Showing {data.length} telecallers</span>
          <span>Sorted by total calls</span>
        </div>
      </div>
    </div>
  );
}

export default TelecallerCalls;
