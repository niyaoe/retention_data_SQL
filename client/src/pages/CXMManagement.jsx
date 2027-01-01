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
} from "react-icons/fi";
import api from "../services/api";
import "./ServiceAdviserManagement.css";

const EMPTY_FORM = { cxmName: "", branchId: "" };

function CXMManagement() {
  const [cxms, setCxms] = useState([]);
  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [search, setSearch] = useState("");
  const [branchFilter, setBranchFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);

  const loadData = async (showLoader = true) => {
    if (showLoader) setLoading(true);
    setError("");

    try {
      const [cxmRes, branchRes] = await Promise.all([
        api.get("/cxm"),
        api.get("/branches"),
      ]);

      setCxms(cxmRes.data.cxms || []);
      setBranches(branchRes.data.branches || []);
    } catch (err) {
      setError(err.response?.data?.message || "Unable to load CXMs.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();

    return cxms.filter((cxm) => {
      const matchesText = [
        cxm.cxmName,
        cxm.branchName,
        cxm.dmsName,
      ].some((value) =>
        String(value || "").toLowerCase().includes(q)
      );

      const matchesBranch =
        branchFilter === "all" ||
        String(cxm.branchId) === branchFilter;

      const matchesStatus =
        statusFilter === "all" ||
        (statusFilter === "active" ? cxm.isActive : !cxm.isActive);

      return matchesText && matchesBranch && matchesStatus;
    });
  }, [cxms, search, branchFilter, statusFilter]);

  const activeCount = cxms.filter((cxm) => cxm.isActive).length;
  const inactiveCount = cxms.length - activeCount;

  const openCreate = () => {
    setError("");
    setSuccess("");
    setEditing(null);
    setForm(EMPTY_FORM);
    setShowForm(true);
  };

  const openEdit = (cxm) => {
    setError("");
    setSuccess("");
    setEditing(cxm);
    setForm({
      cxmName: cxm.cxmName || "",
      branchId: String(cxm.branchId || ""),
    });
    setShowForm(true);
  };

  const closeForm = () => {
    if (saving) return;
    setShowForm(false);
    setEditing(null);
    setForm(EMPTY_FORM);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    setSuccess("");

    if (!form.cxmName.trim() || !form.branchId) {
      setError("CXM name and branch are required.");
      return;
    }

    setSaving(true);

    try {
      const payload = {
        cxmName: form.cxmName.trim(),
        branchId: Number(form.branchId),
      };

      if (editing) {
        await api.put(`/cxm/${editing.id}`, payload);
        setSuccess("CXM updated successfully.");
      } else {
        await api.post("/cxm", payload);
        setSuccess("CXM created successfully.");
      }

      setShowForm(false);
      setEditing(null);
      setForm(EMPTY_FORM);
      await loadData(false);
    } catch (err) {
      setError(err.response?.data?.message || "Unable to save CXM.");
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (cxm) => {
    const isActive = !cxm.isActive;
    const action = isActive ? "activate" : "deactivate";

    if (!window.confirm(`Are you sure you want to ${action} ${cxm.cxmName}?`)) {
      return;
    }

    setError("");
    setSuccess("");

    try {
      await api.patch(`/cxm/${cxm.id}/status`, { isActive });

      setSuccess(
        `${cxm.cxmName} ${isActive ? "activated" : "deactivated"} successfully.`
      );

      await loadData(false);
    } catch (err) {
      setError(err.response?.data?.message || `Unable to ${action} CXM.`);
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
            <h2>CXM Management</h2>
            <p>Manage CXMs and their branch assignments</p>
          </div>
        </div>

        <div className="rd-kit-advisers-heading-actions">
          <button className="rd-kit-advisers-add" onClick={openCreate}>
            <FiPlus /> Add CXM
          </button>

          <button
            className="rd-kit-advisers-refresh"
            onClick={() => loadData()}
            disabled={loading}
          >
            <FiRefreshCw
              className={loading ? "rd-kit-advisers-spin" : ""}
            />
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
          <span className="total"><FiUsers /></span>
          <div>
            <small>Total CXMs</small>
            <strong>{cxms.length}</strong>
          </div>
        </div>

        <div className="rd-kit-advisers-stat">
          <span className="active"><FiCheckCircle /></span>
          <div>
            <small>Active CXMs</small>
            <strong>{activeCount}</strong>
          </div>
        </div>

        <div className="rd-kit-advisers-stat">
          <span className="inactive"><FiPower /></span>
          <div>
            <small>Inactive CXMs</small>
            <strong>{inactiveCount}</strong>
          </div>
        </div>
      </div>

      <div className="rd-kit-advisers-toolbar">
        <div className="rd-kit-advisers-search">
          <FiSearch />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search CXM, branch, DMS name..."
          />
          {search && (
            <button onClick={() => setSearch("")}>
              <FiX />
            </button>
          )}
        </div>

        <select
          value={branchFilter}
          onChange={(event) => setBranchFilter(event.target.value)}
        >
          <option value="all">All Branches</option>
          {branches.map((branch) => (
            <option key={branch.id} value={String(branch.id)}>
              {branch.branchName || branch.branch_name}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value)}
        >
          <option value="all">All Status</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>

        <span className="rd-kit-advisers-count">
          {filtered.length} / {cxms.length}
        </span>
      </div>

      <div className="rd-kit-advisers-table-wrap">
        <table className="rd-kit-advisers-table">
          <thead>
            <tr>
              <th>#</th>
              <th>CXM</th>
              <th>Branch</th>
              <th>DMS Location</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>

          <tbody>
            {loading ? (
              <tr>
                <td colSpan="6" className="rd-kit-advisers-empty">
                  <FiRefreshCw className="rd-kit-advisers-spin" />
                  Loading CXMs...
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan="6" className="rd-kit-advisers-empty">
                  No CXMs found
                </td>
              </tr>
            ) : (
              filtered.map((cxm, index) => (
                <tr key={cxm.id}>
                  <td className="rd-kit-advisers-number">{index + 1}</td>

                  <td>
                    <div className="rd-kit-advisers-name">
                      <span><FiUserCheck /></span>
                      <strong>{cxm.cxmName || "—"}</strong>
                    </div>
                  </td>

                  <td>
                    <span className="rd-kit-advisers-branch">
                      <FiGitBranch /> {cxm.branchName || "—"}
                    </span>
                  </td>

                  <td>{cxm.dmsName || "—"}</td>

                  <td>
                    <span
                      className={`rd-kit-advisers-status ${
                        cxm.isActive ? "active" : "inactive"
                      }`}
                    >
                      <i />
                      {cxm.isActive ? "Active" : "Inactive"}
                    </span>
                  </td>

                  <td>
                    <div className="rd-kit-advisers-actions">
                      <button
                        className="edit"
                        title="Edit CXM"
                        onClick={() => openEdit(cxm)}
                      >
                        <FiEdit2 />
                      </button>

                      <button
                        className={`power ${
                          cxm.isActive ? "active" : "inactive"
                        }`}
                        title={
                          cxm.isActive ? "Deactivate CXM" : "Activate CXM"
                        }
                        onClick={() => toggleStatus(cxm)}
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
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeForm();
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
                  <h3>{editing ? "Update CXM" : "Create CXM"}</h3>
                  <small>CXM information</small>
                </div>
              </div>

              <button onClick={closeForm} disabled={saving}>
                <FiX />
              </button>
            </div>

            <form onSubmit={handleSubmit}>
              <div className="rd-kit-advisers-modal-body">
                <label>
                  CXM Name <b>*</b>
                  <input
                    autoFocus
                    value={form.cxmName}
                    onChange={(event) =>
                      setForm((previous) => ({
                        ...previous,
                        cxmName: event.target.value.toUpperCase(),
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
                    onChange={(event) =>
                      setForm((previous) => ({
                        ...previous,
                        branchId: event.target.value,
                      }))
                    }
                    required
                  >
                    <option value="">Select branch</option>
                    {branches.map((branch) => (
                      <option key={branch.id} value={branch.id}>
                        {branch.branchName || branch.branch_name}
                        {branch.dmsName ? ` (${branch.dmsName})` : ""}
                      </option>
                    ))}
                  </select>
                </label>

                {editing && (
                  <p className="rd-kit-advisers-source-note">
                    Source: Manual. Status is managed separately.
                  </p>
                )}
              </div>

              <div className="rd-kit-advisers-modal-foot">
                <button
                  type="button"
                  onClick={closeForm}
                  disabled={saving}
                >
                  Cancel
                </button>

                <button type="submit" disabled={saving}>
                  <FiSave />
                  {saving
                    ? "Saving..."
                    : editing
                      ? "Update CXM"
                      : "Create CXM"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}

export default CXMManagement;