import { useEffect, useState } from "react";
import { FiX, FiPlus, FiLoader } from "react-icons/fi";
import api from "../services/api";
import "./CreateChassisModal.css";

const initialForm = {
  chassisNumber: "",
  modelGroup: "",
  segment: "",
  mobileNumber: "",
  address: "",
  postalCode: "",
  saleBranch: "",
  customerName: "",
  registrationNumber: "",
  customSaleBranch: "",
};

function CreateChassisModal({ onClose, onCreated }) {
  const [form, setForm] = useState(initialForm);
  const [models, setModels] = useState([]);
  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const loadOptions = async () => {
      try {
        const { data } = await api.get("/chassis-master/create-options");
        setModels(data.models || []);
        setBranches(data.branches || []);
      } catch (err) {
        setError(err.response?.data?.message || "Unable to load options");
      } finally {
        setLoading(false);
      }
    };

    loadOptions();
  }, []);

  const updateField = (e) => {
    const { name, value } = e.target;

    if (name === "mobileNumber" && !/^\d{0,10}$/.test(value)) return;
    if (name === "postalCode" && !/^\d{0,6}$/.test(value)) return;

    setForm((prev) => {
      const next = { ...prev, [name]: value };

      if (name === "modelGroup") {
        const selected = models.find((model) => model.model_group === value);
        next.segment = selected?.sub_segment || "";
      }

      return next;
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (!/^\d{10}$/.test(form.mobileNumber)) {
      setError("Enter a valid 10-digit phone number");
      return;
    }

    if (!/^\d{6}$/.test(form.postalCode)) {
      setError("Enter a valid 6-digit PIN code");
      return;
    }

    try {
      setSaving(true);

      const payload = {
        ...form,
        saleBranch:
          form.saleBranch === "Other"
            ? form.customSaleBranch.trim()
            : form.saleBranch,
      };

      const { data } = await api.post("/chassis-master", payload);

      onCreated?.(data);
      onClose();
    } catch (err) {
      setError(err.response?.data?.message || "Unable to create chassis");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="create-chassis-overlay" onMouseDown={onClose}>
      <div
        className="create-chassis-modal"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="create-chassis-header">
          <div>
            <span>CHASSIS MASTER</span>
            <h3>Create Chassis</h3>
          </div>
          <button type="button" onClick={onClose}>
            <FiX />
          </button>
        </div>

        {loading ? (
          <div className="create-chassis-loading">
            <FiLoader className="create-chassis-spin" />
            Loading form options...
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            <div className="create-chassis-grid">
              <label>
                Chassis Number *
                <input
                  name="chassisNumber"
                  value={form.chassisNumber}
                  onChange={updateField}
                  placeholder="Enter chassis number"
                  required
                  maxLength={100}
                />
              </label>

              <label>
                Model *
                <select
                  name="modelGroup"
                  value={form.modelGroup}
                  onChange={updateField}
                  required
                >
                  <option value="">Select model</option>
                  {models.map((model) => (
                    <option key={model.id} value={model.model_group}>
                      {model.model_group}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                Registration Number
                <input
                  name="registrationNumber"
                  value={form.registrationNumber}
                  onChange={updateField}
                  placeholder="Enter registration number"
                  maxLength={30}
                />
              </label>

              <label>
                Segment
                <input
                  value={form.segment}
                  readOnly
                  placeholder="Auto populated"
                />
              </label>

              <label>
                Sale Branch (ERAM) *
                <select
                  name="saleBranch"
                  value={form.saleBranch}
                  onChange={updateField}
                  required
                >
                  <option value="">Select sale branch</option>

                  {branches.map((branch) => (
                    <option key={branch} value={branch}>
                      {branch}
                    </option>
                  ))}

                  <option value="Other">Other</option>
                </select>
              </label>

              {form.saleBranch === "Other" && (
                <label>
                  Other than ERAM *
                  <input
                    name="customSaleBranch"
                    value={form.customSaleBranch}
                    onChange={updateField}
                    placeholder="Enter branch name"
                    required
                  />
                </label>
              )}

              <label>
                Customer Name *
                <input
                  name="customerName"
                  value={form.customerName}
                  onChange={updateField}
                  placeholder="Enter customer name"
                  required
                />
              </label>

              <label>
                Phone Number *
                <input
                  name="mobileNumber"
                  value={form.mobileNumber}
                  onChange={updateField}
                  placeholder="10-digit mobile number"
                  inputMode="numeric"
                  required
                />
              </label>

              <label>
                PIN Code *
                <input
                  name="postalCode"
                  value={form.postalCode}
                  onChange={updateField}
                  placeholder="6-digit PIN code"
                  inputMode="numeric"
                  required
                />
              </label>

              <label>
                Address
                <textarea
                  name="address"
                  value={form.address}
                  onChange={updateField}
                  placeholder="Enter customer address"
                  rows={2}
                />
              </label>
            </div>

            {error && <div className="create-chassis-error">{error}</div>}

            <div className="create-chassis-footer">
              <button
                type="button"
                className="create-chassis-cancel"
                onClick={onClose}
              >
                Cancel
              </button>
              <button type="submit" disabled={saving}>
                {saving ? (
                  <FiLoader className="create-chassis-spin" />
                ) : (
                  <FiPlus />
                )}
                {saving ? "Creating..." : "Create Chassis"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

export default CreateChassisModal;
