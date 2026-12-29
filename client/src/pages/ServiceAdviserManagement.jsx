import { useEffect, useMemo, useState } from "react";
import {
  FiUserCheck,
  FiSearch,
  FiRefreshCw,
  FiPlus,
  FiEdit2,
  FiPower,
  FiSave,
  FiX,
  FiAlertCircle,
  FiCheckCircle,
  FiUsers,
  FiGitBranch,
  FiDownloadCloud,
} from "react-icons/fi";
import api from "../services/api";
import "./ServiceAdviserManagement.css";

const emptyForm = { adviserName: "", branchId: "" };

function ServiceAdviserManagement() {
  const [advisers, setAdvisers] = useState([]);
  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [search, setSearch] = useState("");
  const [branchFilter, setBranchFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyForm);

  const loadData = async (showLoader = true) => {
    if (showLoader) setLoading(true);
    setError("");
    try {
      const [adviserRes, branchRes] = await Promise.all([
        api.get("/service-advisers"),
        api.get("/branches"),
      ]);
      setAdvisers(adviserRes.data.advisers || []);
      setBranches(branchRes.data.branches || []);
    } catch (err) {
      setError(
        err.response?.data?.message || "Unable to load service advisers.",
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return advisers.filter((a) => {
      const matchesText = [
        a.adviserName,
        a.branchName,
        a.dmsName,
        a.source,
      ].some((v) =>
        String(v || "")
          .toLowerCase()
          .includes(q),
      );
      const matchesBranch =
        branchFilter === "all" || String(a.branchId) === branchFilter;
      const matchesStatus =
        statusFilter === "all" ||
        (statusFilter === "active" ? a.isActive : !a.isActive);
      return matchesText && matchesBranch && matchesStatus;
    });
  }, [advisers, search, branchFilter, statusFilter]);

  const activeCount = advisers.filter((a) => a.isActive).length;
  const inactiveCount = advisers.length - activeCount;
  const sourceCount = advisers.filter(
    (a) => a.source === "service_data",
  ).length;

  const openCreate = () => {
    setError("");
    setSuccess("");
    setEditing(null);
    setForm(emptyForm);
    setShowForm(true);
  };

  const openEdit = (adviser) => {
    setError("");
    setSuccess("");
    setEditing(adviser);
    setForm({
      adviserName: adviser.adviserName || "",
      branchId: String(adviser.branchId || ""),
    });
    setShowForm(true);
  };

  const closeForm = () => {
    if (saving) return;
    setShowForm(false);
    setEditing(null);
    setForm(emptyForm);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");
    if (!form.adviserName.trim() || !form.branchId) {
      setError("Adviser name and branch are required.");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        adviserName: form.adviserName.trim(),
        branchId: Number(form.branchId),
      };
      if (editing) {
        await api.put(`/service-advisers/${editing.id}`, payload);
        setSuccess("Service adviser updated successfully.");
      } else {
        await api.post("/service-advisers", payload);
        setSuccess("Service adviser created successfully.");
      }
      setShowForm(false);
      setEditing(null);
      setForm(emptyForm);
      await loadData(false);
    } catch (err) {
      setError(
        err.response?.data?.message || "Unable to save service adviser.",
      );
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (adviser) => {
    const isActive = !adviser.isActive;
    const action = isActive ? "activate" : "deactivate";
    if (
      !window.confirm(
        `Are you sure you want to ${action} ${adviser.adviserName}?`,
      )
    )
      return;
    setError("");
    setSuccess("");
    try {
      await api.patch(`/service-advisers/${adviser.id}/status`, { isActive });
      setSuccess(
        `${adviser.adviserName} ${isActive ? "activated" : "deactivated"} successfully.`,
      );
      await loadData(false);
    } catch (err) {
      setError(err.response?.data?.message || `Unable to ${action} adviser.`);
    }
  };

  const syncAdvisers = async () => {
    if (
      !window.confirm(
        "Sync service advisers from service data? Existing adviser status and manual records will be preserved.",
      )
    )
      return;
    setError("");
    setSuccess("");
    setSyncing(true);
    try {
      const response = await api.post("/service-advisers/sync");
      setSuccess(
        response.data.message ||
          `Sync completed. Inserted: ${response.data.inserted ?? 0}`,
      );
      await loadData(false);
    } catch (err) {
      setError(
        err.response?.data?.message || "Unable to sync service advisers.",
      );
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="rd-kit-advisers-page">
      <div className="rd-kit-advisers-heading">
        <div className="rd-kit-advisers-heading-left">
          <span className="rd-kit-advisers-heading-icon">
            <FiUserCheck />
          </span>
          <div>
            <h2>Service Adviser Management</h2>
            <p>Manage advisers and their branch assignments</p>
          </div>
        </div>
        <div className="rd-kit-advisers-heading-actions">
          <button className="rd-kit-advisers-add" onClick={openCreate}>
            <FiPlus /> Add Adviser
          </button>
          <button
            className="rd-kit-advisers-sync"
            onClick={syncAdvisers}
            disabled={syncing || loading}
          >
            <FiDownloadCloud
              className={syncing ? "rd-kit-advisers-spin" : ""}
            />{" "}
            {syncing ? "Syncing..." : "Sync Data"}
          </button>
          <button
            className="rd-kit-advisers-refresh"
            onClick={() => loadData()}
            disabled={loading}
          >
            <FiRefreshCw className={loading ? "rd-kit-advisers-spin" : ""} />{" "}
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="rd-kit-advisers-alert">
          <FiAlertCircle />
          <span>{error}</span>
          <button onClick={() => setError("")}>
            <FiX />
          </button>
        </div>
      )}
      {success && (
        <div className="rd-kit-advisers-success">
          <FiCheckCircle />
          <span>{success}</span>
          <button onClick={() => setSuccess("")}>
            <FiX />
          </button>
        </div>
      )}

      <div className="rd-kit-advisers-summary">
        <div className="rd-kit-advisers-stat">
          <span className="total">
            <FiUsers />
          </span>
          <div>
            <small>Total Advisers</small>
            <strong>{advisers.length}</strong>
          </div>
        </div>
        <div className="rd-kit-advisers-stat">
          <span className="active">
            <FiCheckCircle />
          </span>
          <div>
            <small>Active Advisers</small>
            <strong>{activeCount}</strong>
          </div>
        </div>
        <div className="rd-kit-advisers-stat">
          <span className="inactive">
            <FiPower />
          </span>
          <div>
            <small>Inactive Advisers</small>
            <strong>{inactiveCount}</strong>
          </div>
        </div>
        <div className="rd-kit-advisers-stat">
          <span className="source">
            <FiDownloadCloud />
          </span>
          <div>
            <small>From Service Data</small>
            <strong>{sourceCount}</strong>
          </div>
        </div>
      </div>

      <div className="rd-kit-advisers-toolbar">
        <div className="rd-kit-advisers-search">
          <FiSearch />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search adviser, branch, DMS name..."
          />
          {search && (
            <button onClick={() => setSearch("")}>
              <FiX />
            </button>
          )}
        </div>
        <select
          value={branchFilter}
          onChange={(e) => setBranchFilter(e.target.value)}
          aria-label="Filter by branch"
        >
          <option value="all">All Branches</option>
          {branches.map((b) => (
            <option key={b.id} value={String(b.id)}>
              {b.branchName || b.branch_name}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter by status"
        >
          <option value="all">All Status</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
        <span className="rd-kit-advisers-count">
          {filtered.length} / {advisers.length}
        </span>
      </div>

      <div className="rd-kit-advisers-table-wrap">
        <table className="rd-kit-advisers-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Service Adviser</th>
              <th>Branch</th>
              <th>DMS Location</th>
              <th>Source</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan="7" className="rd-kit-advisers-empty">
                  <FiRefreshCw className="rd-kit-advisers-spin" /> Loading
                  service advisers...
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan="7" className="rd-kit-advisers-empty">
                  No service advisers found
                </td>
              </tr>
            ) : (
              filtered.map((a, index) => (
                <tr key={a.id}>
                  <td className="rd-kit-advisers-number">{index + 1}</td>
                  <td>
                    <div className="rd-kit-advisers-name">
                      <span>
                        <FiUserCheck />
                      </span>
                      <strong>{a.adviserName || "—"}</strong>
                    </div>
                  </td>
                  <td>
                    <span className="rd-kit-advisers-branch">
                      <FiGitBranch /> {a.branchName || "—"}
                    </span>
                  </td>
                  <td>{a.dmsName || "—"}</td>
                  <td>
                    <span
                      className={`rd-kit-advisers-source ${a.source === "manual" ? "manual" : "service"}`}
                    >
                      {a.source === "manual" ? "Manual" : "Service Data"}
                    </span>
                  </td>
                  <td>
                    <span
                      className={`rd-kit-advisers-status ${a.isActive ? "active" : "inactive"}`}
                    >
                      <i />
                      {a.isActive ? "Active" : "Inactive"}
                    </span>
                  </td>
                  <td>
                    <div className="rd-kit-advisers-actions">
                      <button
                        className="edit"
                        title="Edit adviser"
                        onClick={() => openEdit(a)}
                      >
                        <FiEdit2 />
                      </button>
                      <button
                        className={`power ${a.isActive ? "active" : "inactive"}`}
                        title={
                          a.isActive ? "Deactivate adviser" : "Activate adviser"
                        }
                        onClick={() => toggleStatus(a)}
                      >
                        <FiPower />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {showForm && (
        <div
          className="rd-kit-advisers-overlay"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) closeForm();
          }}
        >
          <section
            className="rd-kit-advisers-modal"
            role="dialog"
            aria-modal="true"
          >
            <div className="rd-kit-advisers-modal-head">
              <div>
                <span className="rd-kit-advisers-modal-icon">
                  {editing ? <FiEdit2 /> : <FiPlus />}
                </span>
                <div>
                  <h3>
                    {editing
                      ? "Update Service Adviser"
                      : "Create Service Adviser"}
                  </h3>
                  <small>Adviser information</small>
                </div>
              </div>
              <button onClick={closeForm} disabled={saving}>
                <FiX />
              </button>
            </div>
            <form onSubmit={handleSubmit}>
              <div className="rd-kit-advisers-modal-body">
                <label>
                  Service Adviser Name <b>*</b>
                  <input
                    autoFocus
                    value={form.adviserName}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        adviserName: e.target.value.toUpperCase(),
                      }))
                    }
                    required
                    autoComplete="off"
                  />
                </label>
                <label>
                  Branch <b>*</b>
                  <select
                    value={form.branchId}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, branchId: e.target.value }))
                    }
                    required
                  >
                    <option value="">Select branch</option>
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.branchName || b.branch_name}{" "}
                        {b.dmsName ? `(${b.dmsName})` : ""}
                      </option>
                    ))}
                  </select>
                </label>
                {editing && (
                  <p className="rd-kit-advisers-source-note">
                    Source:{" "}
                    {editing.source === "manual" ? "Manual" : "Service Data"}.
                    Status is managed separately.
                  </p>
                )}
              </div>
              <div className="rd-kit-advisers-modal-foot">
                <button type="button" onClick={closeForm} disabled={saving}>
                  Cancel
                </button>
                <button type="submit" disabled={saving}>
                  <FiSave />
                  {saving
                    ? "Saving..."
                    : editing
                      ? "Update Adviser"
                      : "Create Adviser"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}

export default ServiceAdviserManagement;
