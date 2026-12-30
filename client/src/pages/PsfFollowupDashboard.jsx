import { useCallback, useEffect, useState } from "react";
import { useOutletContext } from "react-router-dom";
import {
  FiSearch,
  FiRefreshCw,
  FiClock,
  FiX,
  FiChevronLeft,
  FiChevronRight,
  FiPhoneCall,
} from "react-icons/fi";
import api from "../services/api";
import PsfCallModal from "../components/psf/PsfCallModal";
import PsfCallHistoryModal from "../components/psf/PsfCallHistoryModal";
import "./PsfFollowupDashboard.css";

const tabs = [
  ["today", "Today"],
  ["overdue", "Overdue"],
  ["upcoming", "Upcoming"],
  ["completed", "Completed"],
];

const fmt = (value) =>
  value
    ? new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Kolkata",
        day: "2-digit",
        month: "short",
        year: "numeric",
      }).format(new Date(value))
    : "—";

const formatNumber = (value) => Number(value || 0).toLocaleString("en-IN");

export default function PsfFollowupDashboard() {
  const { user } = useOutletContext();
  const [tab, setTab] = useState("today");
  const [rows, setRows] = useState([]);
  const [page, setPage] = useState(1);
  const [pg, setPg] = useState({});
  const [search, setSearch] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [branchId, setBranchId] = useState("");
  const [date, setDate] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(null);
  const [call, setCall] = useState(null);
  const [history, setHistory] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await api.get("/psf/follow-ups", {
        params: {
          tab,
          page,
          limit: 25,
          search: search.trim(),
          employeeId: user?.role === "user" ? undefined : employeeId || undefined,
          branchId: branchId || undefined,
          date: date || undefined,
        },
      });
      setRows(response.data.data || []);
      setPg(response.data.pagination || {});
    } catch (e) {
      setError(e.response?.data?.message || "Unable to load follow-ups");
    } finally {
      setLoading(false);
    }
  }, [tab, page, search, employeeId, branchId, date, user?.role]);

  useEffect(() => { load(); }, [load]);

  const complete = async (record) => {
    if (!window.confirm("Complete this follow-up?")) return;
    setBusy(record.history_id);
    setError("");
    try {
      await api.patch(`/psf/follow-ups/${record.history_id}/complete`);
      await load();
    } catch (e) {
      setError(e.response?.data?.message || "Unable to complete follow-up");
    } finally {
      setBusy(null);
    }
  };

  const clearFilters = () => {
    setSearch("");
    setEmployeeId("");
    setBranchId("");
    setDate("");
    setPage(1);
  };

  const refresh = () => load();

  return (
    <main className="psf-followup-page">
      <header className="psf-followup-header">
        <div className="psf-followup-title">
          <div className="psf-followup-breadcrumb">CUSTOMER EXPERIENCE / PSF MANAGEMENT</div>
          <h2>PSF Follow-up Dashboard</h2>
          <p>Track and manage assigned customer follow-ups</p>
        </div>

        <div className="psf-followup-header-right">
          <span className="psf-followup-record-count">
            {formatNumber(pg.totalRecords)} Results
          </span>

          <div className="psf-followup-counts">
            <div><span>Current Page</span><strong>{pg.currentPage || page} / {pg.totalPages || 1}</strong></div>
            <div><span>Per Page</span><strong>25</strong></div>
          </div>

          <form
            className="psf-followup-search"
            onSubmit={(e) => { e.preventDefault(); setPage(1); load(); }}
          >
            <FiSearch />
            <input
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Search customer, chassis, RO..."
            />
            {search && (
              <button type="button" title="Clear search" onClick={() => { setSearch(""); setPage(1); }}>
                <FiX />
              </button>
            )}
          </form>

          <button className="psf-followup-action" type="button" onClick={refresh} disabled={loading}>
            <FiRefreshCw className={loading ? "psf-followup-spin" : ""} /> Refresh
          </button>
          <button className="psf-followup-action" type="button" onClick={clearFilters} disabled={loading}>
            <FiX /> Clear Filters
          </button>
        </div>
      </header>

      <section className="psf-followup-card">
        <nav className="psf-followup-tabs" aria-label="Follow-up status">
          {tabs.map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={tab === key ? "active" : ""}
              onClick={() => { setTab(key); setPage(1); }}
            >
              {label}
            </button>
          ))}
        </nav>

        <div className="psf-followup-toolbar">
          <div className="psf-followup-toolbar-label">
            <strong>{tabs.find(([key]) => key === tab)?.[1]} follow-ups</strong>
            <span>{formatNumber(pg.totalRecords)} matching records</span>
          </div>

          <div className="psf-followup-filters">
            {user?.role !== "user" && (
              <>
                <input
                  type="number"
                  min="1"
                  value={employeeId}
                  onChange={(e) => { setEmployeeId(e.target.value); setPage(1); }}
                  placeholder="Employee ID"
                  aria-label="Employee ID"
                />
                <input
                  type="number"
                  min="1"
                  value={branchId}
                  onChange={(e) => { setBranchId(e.target.value); setPage(1); }}
                  placeholder="Branch ID"
                  aria-label="Branch ID"
                />
              </>
            )}
            <input
              type="date"
              value={date}
              onChange={(e) => { setDate(e.target.value); setPage(1); }}
              aria-label="Filter by date"
            />
          </div>
        </div>

        {error && <div className="psf-followup-error">{error}</div>}

        <div className="psf-followup-table-scroll">
          <table className="psf-followup-table">
            <thead>
              <tr>
                <th>Customer / Vehicle</th>
                <th>Follow-up Date</th>
                <th>Branch</th>
                <th>Assigned To</th>
                <th>Concern</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan="7" className="psf-followup-message">Loading follow-ups...</td></tr>
              ) : rows.length === 0 ? (
                <tr><td colSpan="7" className="psf-followup-message">No follow-ups found</td></tr>
              ) : rows.map((record) => (
                <tr key={record.history_id}>
                  <td className="psf-followup-customer">
                    <strong>{record.customer_name || "—"}</strong>
                    <small>{record.registration_number || "—"} · {record.model || "—"}</small>
                    <small>Chassis: {record.chassis_no || "—"} · RO: {record.ro_number || "—"}</small>
                  </td>
                  <td className="psf-followup-date">
                    <strong>{fmt(record.followup_date)}</strong>
                    <small>Call: {fmt(record.call_date)}</small>
                  </td>
                  <td>{record.branch_short || record.branch_name || "—"}</td>
                  <td>{record.assigned_to_name || "—"}</td>
                  <td>{record.concern_type_name || "—"}</td>
                  <td>
                    <span className={`psf-followup-pill ${String(record.followup_status || "unknown").toLowerCase()}`}>
                      {record.followup_status || "—"}
                    </span>
                  </td>
                  <td>
                    <div className="psf-followup-row-actions">
                      <button
                        type="button"
                        title="Call history"
                        onClick={() => setHistory({ id: record.psf_record_id, ...record })}
                      >
                        <FiClock />
                      </button>
                      {record.followup_status === "Pending" &&
                        Number(record.followup_assigned_to) === Number(user?.id) && (
                          <button
                            type="button"
                            className="complete"
                            disabled={busy === record.history_id}
                            onClick={() => complete(record)}
                          >
                            {busy === record.history_id ? "…" : "Complete"}
                          </button>
                        )}
                      <button
                        type="button"
                        className="call"
                        onClick={() => setCall({ id: record.psf_record_id, ...record })}
                      >
                        <FiPhoneCall />
                        Call
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <footer className="psf-followup-pagination">
          <span>
            Showing {rows.length} results · Page {pg.currentPage || page} of {pg.totalPages || 1}
          </span>
          <div>
            <button type="button" disabled={loading || page <= 1} onClick={() => setPage((p) => p - 1)}>
              <FiChevronLeft /> Previous
            </button>
            <button type="button" disabled={loading || !pg.hasNextPage} onClick={() => setPage((p) => p + 1)}>
              Next <FiChevronRight />
            </button>
          </div>
        </footer>
      </section>

      {call && (
        <PsfCallModal
          record={call}
          onClose={() => setCall(null)}
          onSaved={() => { setCall(null); load(); }}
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
