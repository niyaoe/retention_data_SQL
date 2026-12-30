import { useCallback, useEffect, useState } from "react";
import { useOutletContext } from "react-router-dom";
import {
  FiPhoneCall,
  FiClock,
  FiRefreshCw,
  FiSearch,
  FiX,
  FiChevronLeft,
  FiChevronRight,
} from "react-icons/fi";
import api from "../services/api";
import PsfCallModal from "../components/psf/PsfCallModal";
import PsfCallHistoryModal from "../components/psf/PsfCallHistoryModal";
import "./PsfDashboard.css";

const zero = { summary: {}, followUps: {}, employeePerformance: [] };
const zeroSectionSummary = { open: 0, pending: 0, closed: 0, total: 0 };

export default function PsfDashboard() {
  const { user } = useOutletContext();
  const [dash, setDash] = useState(zero);
  const [rows, setRows] = useState([]);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({});
  const [sectionSummary, setSectionSummary] = useState(zeroSectionSummary);
  const [search, setSearch] = useState("");
  const [section, setSection] = useState("");
  const [branchId, setBranchId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [call, setCall] = useState(null);
  const [history, setHistory] = useState(null);

  const loadDash = useCallback(async () => {
    try {
      const r = await api.get("/psf/dashboard");
      setDash(r.data.data || zero);
    } catch (e) {
      setError(e.response?.data?.message || "Dashboard load failed");
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const r = await api.get("/psf/records", {
        params: {
          page,
          limit: 25,
          search: search.trim(),
          section: section || undefined,
          branchId: branchId || undefined,
        },
      });
      setRows(r.data.data || []);
      setPagination(r.data.pagination || {});
      setSectionSummary(r.data.summary || zeroSectionSummary);
    } catch (e) {
      setError(e.response?.data?.message || "Records load failed");
    } finally {
      setLoading(false);
    }
  }, [page, search, section, branchId]);

  useEffect(() => {
    loadDash();
  }, [loadDash]);
  useEffect(() => {
    load();
  }, [load]);

  const refresh = () => {
    loadDash();
    load();
  };

  const clearFilters = () => {
    setSearch("");
    setSection("");
    setBranchId("");
    setPage(1);
  };

  const date = (value) =>
    value
      ? new Intl.DateTimeFormat("en-GB", {
          timeZone: "Asia/Kolkata",
          day: "2-digit",
          month: "short",
          year: "numeric",
        }).format(new Date(value))
      : "—";

  const formatNumber = (value) => Number(value || 0).toLocaleString("en-IN");
  const summary = dash.summary || {};
  const followUps = dash.followUps || {};

  return (
    <main className="psf-dashboard">
      <header className="psf-dashboard-header">
        <div className="psf-dashboard-title">
          <div className="psf-dashboard-breadcrumb">
            CUSTOMER EXPERIENCE / PSF
          </div>
          <h2>PSF Dashboard</h2>
          <p>Post-service follow-up overview and customer records</p>
        </div>

        <div className="psf-dashboard-header-right">
          <span className="psf-dashboard-record-count">
            {formatNumber(pagination.totalRecords)} Records
          </span>

          <div className="psf-dashboard-counts">
            <div>
              <span>Total Records</span>
              <strong>{formatNumber(summary.totalRecords)}</strong>
            </div>
            <div>
              <span>Current Page</span>
              <strong>
                {pagination.currentPage || page} / {pagination.totalPages || 1}
              </strong>
            </div>
            <div>
              <span>Per Page</span>
              <strong>25</strong>
            </div>
          </div>

          <form
            className="psf-dashboard-search"
            onSubmit={(e) => {
              e.preventDefault();
              setPage(1);
              load();
            }}
          >
            <FiSearch />
            <input
              type="text"
              placeholder="Search chassis, RO, registration, customer..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
            {search && (
              <button
                type="button"
                title="Clear search"
                onClick={() => {
                  setSearch("");
                  setPage(1);
                }}
              >
                <FiX />
              </button>
            )}
          </form>

          <button
            className="psf-dashboard-action"
            type="button"
            onClick={refresh}
            disabled={loading}
          >
            <FiRefreshCw className={loading ? "psf-dashboard-spin" : ""} />{" "}
            Refresh
          </button>
          <button
            className="psf-dashboard-action"
            type="button"
            onClick={clearFilters}
            disabled={loading}
          >
            <FiX /> Clear Filters
          </button>
        </div>
      </header>

      <section className="psf-dashboard-stat-grid">
        {[
          ["Open concerns", sectionSummary.open, "open"],
          ["Pending concerns", sectionSummary.pending, "pending"],
          ["Closed concerns", sectionSummary.closed, "closed"],
          ["Section matches", sectionSummary.total, "total"],
        ].map(([label, value, tone]) => (
          <div
            className={`psf-dashboard-stat psf-dashboard-stat-${tone}`}
            key={label}
          >
            <span>{label}</span>
            <strong>{formatNumber(value)}</strong>
          </div>
        ))}
      </section>

      <section className="psf-dashboard-followup-strip">
        {[
          ["Pending follow-ups", followUps.totalPending],
          ["Due today", followUps.today],
          ["Overdue", followUps.overdue],
          ["Completed this month", followUps.completedThisMonth],
        ].map(([label, value]) => (
          <div key={label}>
            <span>{label}</span>
            <strong>{formatNumber(value)}</strong>
          </div>
        ))}
      </section>

      {error && <div className="psf-dashboard-error">{error}</div>}

      <section className="psf-dashboard-card">
        <div className="psf-dashboard-card-heading">
          <div>
            <h3>PSF Master Records</h3>
            <span>
              {formatNumber(pagination.totalRecords)} matching records
            </span>
          </div>
          <div className="psf-dashboard-filters">
            <select
              value={section}
              onChange={(e) => {
                setSection(e.target.value);
                setPage(1);
              }}
              aria-label="Filter concern section"
            >
              <option value="">All sections</option>
              <option value="Open">Open</option>
              <option value="Pending">Pending</option>
              <option value="Closed">Closed</option>
            </select>
            {user?.role !== "user" && (
              <input
                type="number"
                placeholder="Branch ID"
                aria-label="Branch ID"
                value={branchId}
                onChange={(e) => {
                  setBranchId(e.target.value);
                  setPage(1);
                }}
              />
            )}
          </div>
        </div>

        <div className="psf-dashboard-table-scroll">
          <table className="psf-dashboard-table">
            <thead>
              <tr>
                <th>Customer / Vehicle</th>
                <th>Chassis / RO</th>
                <th>Branch</th>
                <th>Service Adviser</th>
                <th>Concern</th>
                <th>Section</th>
                <th>Call Date</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="8" className="psf-dashboard-message">
                    Loading PSF records...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan="8" className="psf-dashboard-message">
                    No PSF records found
                  </td>
                </tr>
              ) : (
                rows.map((record) => (
                  <tr key={record.id}>
                    <td className="psf-dashboard-customer">
                      <strong>{record.customer_name || "—"}</strong>
                      <small>
                        {record.registration_number || "—"} ·{" "}
                        {record.model || "—"}
                      </small>
                    </td>
                    <td className="psf-dashboard-chassis">
                      <strong>{record.chassis_no || "—"}</strong>
                      <small>RO: {record.ro_number || "—"}</small>
                    </td>
                    <td>{record.branch_short || record.branch_name || "—"}</td>
                    <td>{record.service_advisor_name || "—"}</td>
                    <td>{record.concern_type_name || "—"}</td>
                    <td>
                      <span
                        className={`psf-dashboard-pill ${String(record.psf_section || record.concern_section || "unassigned").toLowerCase()}`}
                      >
                        {record.psf_section || record.concern_section || "Unassigned"}
                      </span>
                    </td>
                    <td>{date(record.call_date)}</td>
                    <td>
                      <div className="psf-dashboard-row-actions">
                        <button
                          type="button"
                          title="Record call"
                          onClick={() => setCall(record)}
                        >
                          <FiPhoneCall />
                        </button>
                        <button
                          type="button"
                          title="Call history"
                          onClick={() => setHistory(record)}
                        >
                          <FiClock />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <footer className="psf-dashboard-pagination">
          <span>
            Showing {rows.length} records · Page{" "}
            {pagination.currentPage || page} of {pagination.totalPages || 1}
          </span>
          <div>
            <button
              type="button"
              disabled={loading || page <= 1}
              onClick={() => setPage((current) => current - 1)}
            >
              <FiChevronLeft /> Previous
            </button>
            <button
              type="button"
              disabled={loading || !pagination.hasNextPage}
              onClick={() => setPage((current) => current + 1)}
            >
              Next <FiChevronRight />
            </button>
          </div>
        </footer>
      </section>

      {dash.employeePerformance?.length > 0 && (
        <section className="psf-dashboard-performance">
          <h3>Employee performance this month</h3>
          <div className="psf-dashboard-performance-scroll">
            <table>
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Total Calls</th>
                  <th>Completed Follow-ups</th>
                </tr>
              </thead>
              <tbody>
                {dash.employeePerformance.map((employee) => (
                  <tr key={employee.userId}>
                    <td>{employee.employeeName}</td>
                    <td>{formatNumber(employee.totalCalls)}</td>
                    <td>{formatNumber(employee.completedFollowups)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {call && (
        <PsfCallModal
          record={call}
          onClose={() => setCall(null)}
          onSaved={() => {
            setCall(null);
            refresh();
          }}
        />
      )}
      {history && (
        <PsfCallHistoryModal
          record={history}
          onClose={() => setHistory(null)}
        />
      )}
    </main>
  );
}
