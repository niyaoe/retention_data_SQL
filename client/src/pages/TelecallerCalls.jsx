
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

function TelecallerCalls() {
  const { user } = useOutletContext();
  const isAdmin = user?.role === "admin";

  const [data, setData] = useState([]);

  const [totals, setTotals] = useState({
    todayFreshCalls: 0,
    todayTotalCalls: 0,
    thisMonthCalls: 0,
    totalCalls: 0,
  });

  const [branches, setBranches] = useState([]);
  const [branchIds, setBranchIds] = useState([]);
  const [dropdownOpen, setDropdownOpen] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchData = async (selectedBranches = branchIds) => {
    try {
      setLoading(true);
      setError("");

      const params = new URLSearchParams();

      if (selectedBranches.length) {
        params.set("branchIds", selectedBranches.join(","));
      }

      const query = params.toString();

      const response = await api.get(
        `/telecaller-calls${query ? `?${query}` : ""}`
      );

      setData(response.data.telecallers || []);

      setTotals({
        todayFreshCalls: Number(response.data.totals?.todayFreshCalls) || 0,
        todayTotalCalls: Number(response.data.totals?.todayTotalCalls) || 0,
        thisMonthCalls: Number(response.data.totals?.thisMonthCalls) || 0,
        totalCalls: Number(response.data.totals?.totalCalls) || 0,
      });

      setBranches(response.data.branches || []);
    } catch (err) {
      console.error(err);

      setError(
        err.response?.data?.message ||
          "Unable to load telecaller performance"
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData([]);
  }, []);

  const toggleBranch = (id) => {
    setBranchIds((previous) =>
      previous.includes(String(id))
        ? previous.filter((item) => item !== String(id))
        : [...previous, String(id)]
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
    fetchData(branchIds);
  };

  const resetFilters = () => {
    setBranchIds([]);
    setDropdownOpen(false);
    fetchData([]);
  };

  const refreshDashboard = () => {
    fetchData(branchIds);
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
            <span>Today Fresh Calls</span>
            <strong>{totals.todayFreshCalls}</strong>
          </div>
        </div>

        <div className="rd-tpc-stat today">
          <div className="rd-tpc-stat-icon">
            <FiPhoneCall />
          </div>

          <div className="rd-tpc-stat-info">
            <span>Today Total Calls</span>
            <strong>{totals.todayTotalCalls}</strong>
          </div>
        </div>

        <div className="rd-tpc-stat month">
          <div className="rd-tpc-stat-icon">
            <FiCalendar />
          </div>

          <div className="rd-tpc-stat-info">
            <span>This Month Calls</span>
            <strong>{totals.thisMonthCalls}</strong>
          </div>
        </div>

        <div className="rd-tpc-stat total">
          <div className="rd-tpc-stat-icon">
            <FiUsers />
          </div>

          <div className="rd-tpc-stat-info">
            <span>Total Calls</span>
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
                          <label
                            key={branch.id}
                            className="rd-tpc-option"
                          >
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
              </>
            )}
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
                <th>Today Fresh Calls</th>
                <th>Today Total Calls</th>
                <th>This Month Calls</th>
                <th>Total Calls</th>
              </tr>
            </thead>

            <tbody>
              {loading && !data.length ? (
                <tr>
                  <td colSpan={7} className="rd-tpc-empty">
                    <FiRefreshCw className="rd-tpc-spin" />
                    Loading telecaller performance...
                  </td>
                </tr>
              ) : data.length ? (
                <>
                  {data.map((caller, index) => (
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
                        {caller.todayFreshCalls}
                      </td>

                      <td className="rd-tpc-number">
                        {caller.todayTotalCalls}
                      </td>

                      <td className="rd-tpc-number">
                        {caller.thisMonthCalls}
                      </td>

                      <td className="rd-tpc-number rd-tpc-total">
                        {caller.totalCalls}
                      </td>
                    </tr>
                  ))}

                  <tr className="rd-tpc-grand-total">
                    <td colSpan={3}>GRAND TOTAL</td>
                    <td>{totals.todayFreshCalls}</td>
                    <td>{totals.todayTotalCalls}</td>
                    <td>{totals.thisMonthCalls}</td>
                    <td>{totals.totalCalls}</td>
                  </tr>
                </>
              ) : (
                <tr>
                  <td colSpan={7} className="rd-tpc-empty">
                    <FiUsers />
                    No telecaller records found.
                  </td>
                </tr>
              )}
            </tbody>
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
