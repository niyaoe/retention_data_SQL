import { useCallback, useEffect, useMemo, useState } from "react";
import { useOutletContext } from "react-router-dom";
import {
  FiRefreshCw,
  FiSearch,
  FiX,
  FiPlus,
  FiEdit2,
  FiTrash2,
  FiChevronLeft,
  FiChevronRight,
  FiSave,
  FiCalendar,
} from "react-icons/fi";

import api from "../services/api";
import "./ReceptionTracker.css";

const EMPTY_FORM = {
  branch: "",
  date: "",
  time: "",
  vehicleNumber: "",
  customerName: "",
  mobileNumber: "",
  model: "",
  serviceType: "",
  serviceAdvisor: "",
  cxm: "",
  visitType: "",
  roNumber: "",
  roOpenDate: "",
  chassisNumber: "",
  deliveryDate: "",
  rsaExpiryDate: "",
  shieldExpiryDate: "",
  remarks: "",
};

const today = () => {
  const date = new Date();
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60000).toISOString().slice(0, 10);
};

const currentTime = () => {
  const date = new Date();
  return `${String(date.getHours()).padStart(2, "0")}:${String(
    date.getMinutes(),
  ).padStart(2, "0")}`;
};

const getDateValue = (value) => {
  if (!value) return "";
  if (typeof value === "string") return value.slice(0, 10);
  return new Date(value).toISOString().slice(0, 10);
};

const formatDate = (value) => {
  const date = getDateValue(value);
  if (!date) return "—";
  const [year, month, day] = date.split("-");
  return `${day}-${month}-${year}`;
};

function ReceptionTracker() {
  const { user } = useOutletContext();

  const isAdmin = user?.role === "admin";
  const canEdit = ["admin", "user", "manager"].includes(user?.role);

  const [records, setRecords] = useState([]);
  const [models, setModels] = useState([]);
  const [branches, setBranches] = useState([]);
  const [serviceTypes, setServiceTypes] = useState([]);
  const [visitTypes, setVisitTypes] = useState([
    "Appointment",
    "Walking",
    "Breakdown",
  ]);

  const [pagination, setPagination] = useState({
    total: 0,
    page: 1,
    limit: 25,
    totalPages: 0,
  });

  const [serviceAdvisers, setServiceAdvisers] = useState([]);
  const [cxms, setCxms] = useState([]);

  const [chassisLookupLoading, setChassisLookupLoading] = useState(false);
  const [chassisLookupError, setChassisLookupError] = useState("");

  const [search, setSearch] = useState("");
  const [branchFilter, setBranchFilter] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState("");

  const selectedModel = models.find((item) => item.model_group === form.model);

  const selectedSubSegment = selectedModel?.sub_segment || "";

  const fetchOptions = useCallback(async () => {
    try {
      const response = await api.get("/reception-tracker/options");
      const data = response.data;

      setModels(data.models || []);
      setBranches(data.branches || []);
      setServiceTypes(data.serviceTypes || []);
      setVisitTypes(data.visitTypes || ["Appointment", "Walking", "Breakdown"]);
    } catch (err) {
      setError(
        err.response?.data?.message ||
          "Unable to load Reception Tracker options.",
      );
    }
  }, []);

  const fetchServiceAdvisers = useCallback(async () => {
    try {
      const response = await api.get("/service-advisers");
      const payload = response.data;

      // Supports either { data: [...] }, { advisers: [...] }, or a direct array.
      const adviserList = Array.isArray(payload)
        ? payload
        : Array.isArray(payload?.data)
          ? payload.data
          : Array.isArray(payload?.advisers)
            ? payload.advisers
            : [];

      setServiceAdvisers(adviserList);
    } catch (err) {
      console.error(
        "Failed to fetch service advisers:",
        err.response?.data || err.message,
      );
      setServiceAdvisers([]);
    }
  }, []);

  const fetchCxms = useCallback(async () => {
    try {
      const response = await api.get("/cxm");
      const payload = response.data;

      const cxmList = Array.isArray(payload)
        ? payload
        : Array.isArray(payload?.data)
          ? payload.data
          : Array.isArray(payload?.cxms)
            ? payload.cxms
            : [];

      setCxms(cxmList);
    } catch (err) {
      console.error("Failed to fetch CXMs:", err.response?.data || err.message);
      setCxms([]);
    }
  }, []);

  const fetchRecords = useCallback(
    async (
      page = 1,
      searchValue = search,
      branchValue = branchFilter,
      fromValue = fromDate,
      toValue = toDate,
    ) => {
      try {
        setLoading(true);
        setError("");

        const params = new URLSearchParams({
          page,
          limit: 25,
          search: searchValue.trim(),
          branch: branchValue,
          fromDate: fromValue,
          toDate: toValue,
        });

        const response = await api.get(
          `/reception-tracker?${params.toString()}`,
        );

        setRecords(response.data.records || []);
        setPagination(
          response.data.pagination || {
            total: 0,
            page: 1,
            limit: 25,
            totalPages: 0,
          },
        );
      } catch (err) {
        setError(
          err.response?.data?.message ||
            "Unable to load Reception Tracker records.",
        );
      } finally {
        setLoading(false);
      }
    },
    [search, branchFilter, fromDate, toDate],
  );

  // Load page options, advisers and the first records page once on mount.
  useEffect(() => {
    fetchOptions();
    fetchServiceAdvisers();
    fetchCxms();
    fetchRecords(1, "", "", "", "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const updateField = (field, value) => {
    setForm((previous) => ({
      ...previous,
      [field]: value,
    }));
  };

  const fetchChassisDetails = async () => {
    const chassisNumber = form.chassisNumber.trim().toUpperCase();

    if (!chassisNumber) {
      updateField("deliveryDate", "");
      setChassisLookupError("");
      return;
    }

    try {
      setChassisLookupLoading(true);
      setChassisLookupError("");

      const response = await api.get(
        `/reception-tracker/lookup-chassis/${encodeURIComponent(chassisNumber)}`,
      );

      setForm((previous) => ({
        ...previous,
        chassisNumber: response.data.chassisNumber,
        deliveryDate: response.data.deliveryDate || "",
      }));
    } catch (error) {
      setForm((previous) => ({
        ...previous,
        deliveryDate: "",
      }));

      setChassisLookupError(
        error.response?.data?.message || "Unable to fetch delivery date",
      );
    } finally {
      setChassisLookupLoading(false);
    }
  };

  const openCreate = () => {
    setEditingRecord(null);
    setFormError("");

    const defaultBranch = isAdmin
      ? ""
      : user?.branch?.branchName || user?.branchId?.branchName || "";

    setForm({
      ...EMPTY_FORM,
      branch: defaultBranch,
      date: today(),
      time: currentTime(),
    });

    setModalOpen(true);
  };

  const openEdit = (record) => {
    setEditingRecord(record);
    setFormError("");

    setForm({
      branch: record.branch || "",
      date: getDateValue(record.date_in),
      time: String(record.time_in || "").slice(0, 5),
      vehicleNumber: record.vehicle_num || "",
      customerName: record.customer_name || "",
      mobileNumber: record.mobile_number || "",
      model: record.model || "",
      serviceType: record.service_type || "",
      serviceAdvisor: record.service_advisor || "",
      cxm: record.cxm || "",
      visitType: record.visit_type || "",
      roNumber: record.ro_number || "",
      roOpenDate: getDateValue(record.ro_open_date),
      chassisNumber: record.chassis_number || "",
      deliveryDate: getDateValue(record.delivery_date),
      rsaExpiryDate: getDateValue(record.rsa_expiry_date),
      shieldExpiryDate: getDateValue(record.shield_expiry_date),
      remarks: record.remarks || "",
    });

    setModalOpen(true);
  };

  const validateForm = () => {
    if (
      !form.branch ||
      !form.date ||
      !form.time ||
      !form.vehicleNumber.trim() ||
      !form.model
    ) {
      return "Please fill Branch, Date, Time, Vehicle Number and Model.";
    }

    if (form.mobileNumber && !/^\d{10}$/.test(form.mobileNumber.trim())) {
      return "Mobile number must contain exactly 10 digits.";
    }

    return "";
  };

  const handleSave = async (event) => {
    event.preventDefault();

    const validationError = validateForm();

    if (validationError) {
      setFormError(validationError);
      return;
    }

    const payload = {
      ...form,
      vehicleNumber: form.vehicleNumber.trim().toUpperCase(),
      customerName: form.customerName.trim(),
      mobileNumber: form.mobileNumber.trim(),
      serviceAdvisor: form.serviceAdvisor.trim(),
      cxm: form.cxm.trim(),
      roNumber: form.roNumber.trim(),
      remarks: form.remarks.trim(),
    };

    try {
      setSaving(true);
      setFormError("");

      if (editingRecord) {
        await api.put(`/reception-tracker/${editingRecord.id}`, payload);
        setNotice("Reception record updated successfully.");
      } else {
        await api.post("/reception-tracker", payload);
        setNotice("Reception record created successfully.");
      }

      setModalOpen(false);
      setEditingRecord(null);
      await fetchRecords(1);
    } catch (err) {
      setFormError(
        err.response?.data?.message || "Unable to save reception record.",
      );
    } finally {
      setSaving(false);
    }
  };

  const filteredServiceAdvisers = useMemo(() => {
    const selectedBranchId = isAdmin
      ? branches.find(
          (branch) =>
            String(branch).trim().toLowerCase() ===
            String(form.branch).trim().toLowerCase(),
        )
        ? serviceAdvisers.find(
            (adviser) =>
              String(adviser.branchName).trim().toLowerCase() ===
              String(form.branch).trim().toLowerCase(),
          )?.branchId
        : null
      : user?.branch?.id || user?.branchId?.id;

    return serviceAdvisers.filter((adviser) => {
      const sameBranch = Number(adviser.branchId) === Number(selectedBranchId);

      const isActive =
        adviser.isActive === true ||
        adviser.isActive === 1 ||
        adviser.isActive === "1" ||
        String(adviser.adviserName || "").trim() ===
          String(form.serviceAdvisor || "").trim();

      return sameBranch && isActive;
    });
  }, [
    serviceAdvisers,
    form.branch,
    form.serviceAdvisor,
    isAdmin,
    user,
    branches,
  ]);

  const filteredCxms = useMemo(() => {
    const selectedBranchId = isAdmin
      ? cxms.find(
          (item) =>
            String(item.branchName).trim().toLowerCase() ===
            String(form.branch).trim().toLowerCase(),
        )?.branchId
      : user?.branch?.id || user?.branchId?.id;

    return cxms.filter((item) => {
      const sameBranch = Number(item.branchId) === Number(selectedBranchId);

      const isActive =
        item.isActive === true ||
        item.isActive === 1 ||
        item.isActive === "1" ||
        String(item.cxmName || "").trim() === String(form.cxm || "").trim();

      return sameBranch && isActive;
    });
  }, [cxms, form.branch, form.cxm, isAdmin, user]);

  const handleDelete = async (record) => {
    const confirmed = window.confirm(
      `Delete reception record #${record.id} for ${
        record.vehicle_num || "this vehicle"
      }?`,
    );

    if (!confirmed) return;

    try {
      setError("");
      await api.delete(`/reception-tracker/${record.id}`);
      setNotice("Reception record deleted successfully.");

      const nextPage =
        records.length === 1 && pagination.page > 1
          ? pagination.page - 1
          : pagination.page;

      await fetchRecords(nextPage);
    } catch (err) {
      setError(
        err.response?.data?.message || "Unable to delete reception record.",
      );
    }
  };

  const handleSearch = (event) => {
    event.preventDefault();
    fetchRecords(1);
  };

  const clearFilters = () => {
    setSearch("");
    setBranchFilter("");
    setFromDate("");
    setToDate("");
    fetchRecords(1, "", "", "", "");
  };

  const formatNumber = (value) => Number(value || 0).toLocaleString("en-IN");

  return (
    <div className="rd-kit-reception">
      <div className="rd-kit-reception-header">
        <div className="rd-kit-reception-title">
          <div className="rd-kit-reception-breadcrumb">
            DATA MANAGEMENT / CHASSIS MASTER / RECEPTION
          </div>
          <h2>Reception Tracker</h2>
          <p>Manage vehicle reception and customer visit records</p>
        </div>

        <div className="rd-kit-reception-header-right">
          <span className="rd-kit-reception-record-count">
            {formatNumber(pagination.total)} Records
          </span>

          <div className="rd-kit-reception-counts">
            <div>
              <span>Total Records</span>
              <strong>{formatNumber(pagination.total)}</strong>
            </div>
            <div>
              <span>Current Page</span>
              <strong>
                {pagination.page} / {pagination.totalPages || 1}
              </strong>
            </div>
            <div>
              <span>Per Page</span>
              <strong>{pagination.limit}</strong>
            </div>
          </div>

          <form className="rd-kit-reception-search" onSubmit={handleSearch}>
            <FiSearch />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search vehicle, customer, mobile, RO..."
            />
            {search && (
              <button
                type="button"
                title="Clear search"
                onClick={() => {
                  setSearch("");
                  fetchRecords(1, "");
                }}
              >
                <FiX />
              </button>
            )}
          </form>

          <button
            type="button"
            className="rd-kit-reception-action"
            disabled={loading}
            onClick={() => fetchRecords(pagination.page)}
          >
            <FiRefreshCw className={loading ? "rd-kit-reception-spin" : ""} />
            Refresh
          </button>

          <button
            type="button"
            className="rd-kit-reception-action"
            onClick={clearFilters}
          >
            <FiX />
            Clear
          </button>

          {canEdit && (
            <button
              type="button"
              className="rd-kit-reception-create"
              onClick={openCreate}
            >
              <FiPlus />
              New Reception
            </button>
          )}
        </div>
      </div>

      <div className="rd-kit-reception-filters">
        {isAdmin && (
          <label>
            <span>Branch</span>
            <select
              value={branchFilter}
              onChange={(event) => {
                const value = event.target.value;
                setBranchFilter(value);
                fetchRecords(1, search, value);
              }}
            >
              <option value="">All Branches</option>
              {branches.map((branch) => (
                <option key={branch} value={branch}>
                  {branch}
                </option>
              ))}
            </select>
          </label>
        )}

        <label>
          <span>From Date</span>
          <input
            type="date"
            value={fromDate}
            onChange={(event) => setFromDate(event.target.value)}
          />
        </label>

        <label>
          <span>To Date</span>
          <input
            type="date"
            value={toDate}
            onChange={(event) => setToDate(event.target.value)}
          />
        </label>

        <button
          type="button"
          className="rd-kit-reception-apply"
          onClick={() => fetchRecords(1)}
        >
          <FiCalendar />
          Apply Filters
        </button>
      </div>

      {notice && (
        <div className="rd-kit-reception-notice">
          <span>{notice}</span>
          <button onClick={() => setNotice("")} type="button">
            <FiX />
          </button>
        </div>
      )}

      {error && (
        <div className="rd-kit-reception-error">
          {error}
          <button type="button" onClick={() => fetchRecords(pagination.page)}>
            Retry
          </button>
        </div>
      )}

      <div className="rd-kit-reception-card">
        {loading ? (
          <div className="rd-kit-reception-message">
            <FiRefreshCw className="rd-kit-reception-spin" />
            Loading Reception Tracker records...
          </div>
        ) : (
          <div className="rd-kit-reception-table-scroll">
            <table className="rd-kit-reception-table">
              <thead>
                <tr>
                  <th>Sl No</th>
                  <th>Branch</th>
                  <th>Vehicle In Date</th>
                  <th>Time</th>
                  <th>Vehicle Number</th>
                  <th>Chassis Number</th>
                  <th>Delivery Date</th>
                  <th>Customer Name</th>
                  <th>Mobile Number</th>
                  <th>Model</th>
                  <th>Subsegment</th>
                  <th>Service Type</th>
                  <th>Service Adviser</th>
                  <th>CXM</th>
                  <th>Visit Type</th>
                  <th>RO Number</th>
                  <th>RO Open Date</th>
                  <th>RSA Expiry</th>
                  <th>Shield Expiry</th>
                  <th>Remarks</th>
                  <th>Actions</th>
                </tr>
              </thead>

              <tbody>
                {records.length ? (
                  records.map((record) => (
                    <tr key={record.id}>
                      <td className="rd-kit-reception-id">{record.id}</td>
                      <td>{record.branch || "—"}</td>
                      <td>{formatDate(record.date_in)}</td>
                      <td>{record.time_in || "—"}</td>
                      <td className="rd-kit-reception-vehicle">
                        {record.vehicle_num || "—"}
                      </td>
                      <td>{record.chassis_number || "—"}</td>
                      <td>{formatDate(record.delivery_date)}</td>
                      <td>{record.customer_name || "—"}</td>
                      <td>{record.mobile_number || "—"}</td>
                      <td>{record.model || "—"}</td>
                      <td>
                        <span className="rd-kit-reception-subsegment">
                          {record.sub_segment || "—"}
                        </span>
                      </td>
                      <td>{record.service_type || "—"}</td>
                      <td>{record.service_advisor || "—"}</td>
                      <td>{record.cxm || "—"}</td>
                      <td>
                        {record.visit_type ? (
                          <span
                            className={`rd-kit-reception-visit rd-kit-reception-visit-${record.visit_type.toLowerCase()}`}
                          >
                            {record.visit_type}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td>{record.ro_number || "—"}</td>
                      <td>{formatDate(record.ro_open_date)}</td>
                      <td>{formatDate(record.rsa_expiry_date)}</td>
                      <td>{formatDate(record.shield_expiry_date)}</td>
                      <td
                        className="rd-kit-reception-remarks"
                        title={record.remarks || ""}
                      >
                        {record.remarks || "—"}
                      </td>
                      <td>
                        <div className="rd-kit-reception-row-actions">
                          {canEdit && (
                            <button
                              type="button"
                              title="Edit record"
                              onClick={() => openEdit(record)}
                            >
                              <FiEdit2 />
                            </button>
                          )}

                          {isAdmin && (
                            <button
                              type="button"
                              className="delete"
                              title="Delete record"
                              onClick={() => handleDelete(record)}
                            >
                              <FiTrash2 />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan="21" className="rd-kit-reception-empty">
                      No reception records found
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="rd-kit-reception-pagination">
        <span>
          Showing {records.length} records on page {pagination.page} of{" "}
          {pagination.totalPages || 1}
        </span>

        <div>
          <button
            type="button"
            disabled={loading || pagination.page <= 1}
            onClick={() => fetchRecords(pagination.page - 1)}
          >
            <FiChevronLeft />
            Previous
          </button>

          <button
            type="button"
            disabled={loading || pagination.page >= pagination.totalPages}
            onClick={() => fetchRecords(pagination.page + 1)}
          >
            Next
            <FiChevronRight />
          </button>
        </div>
      </div>

      {modalOpen && (
        <div
          className="rd-kit-reception-modal-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !saving) {
              setModalOpen(false);
            }
          }}
        >
          <form className="rd-kit-reception-modal" onSubmit={handleSave}>
            <div className="rd-kit-reception-modal-header">
              <div>
                <span>CHASSIS MASTER / RECEPTION</span>
                <h3>{editingRecord ? "Edit Reception" : "New Reception"}</h3>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={() => setModalOpen(false)}
              >
                <FiX />
              </button>
            </div>

            <div className="rd-kit-reception-modal-body">
              {formError && (
                <div className="rd-kit-reception-form-error">{formError}</div>
              )}

              <div className="rd-kit-reception-form-grid">
                <label>
                  Branch <b>*</b>
                  <select
                    value={form.branch}
                    onChange={(event) => {
                      const nextBranch = event.target.value;
                      setForm((previous) => ({
                        ...previous,
                        branch: nextBranch,
                        serviceAdvisor: "",
                        cxm: "",
                      }));
                    }}
                    required
                  >
                    <option value="">Select Branch</option>
                    {branches.map((branch) => (
                      <option key={branch} value={branch}>
                        {branch}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                 Vehicle In Date <b>*</b>
                  <input
                    type="date"
                    value={form.date}
                    onChange={(event) =>
                      updateField("date", event.target.value)
                    }
                    required
                  />
                </label>

                <label>
                  Time <b>*</b>
                  <input
                    type="time"
                    value={form.time}
                    onChange={(event) =>
                      updateField("time", event.target.value)
                    }
                    required
                  />
                </label>

                <label>
                  Vehicle Number <b>*</b>
                  <input
                    value={form.vehicleNumber}
                    onChange={(event) =>
                      updateField(
                        "vehicleNumber",
                        event.target.value.toUpperCase(),
                      )
                    }
                    placeholder="KL11AB1234"
                    required
                  />
                </label>

                <label>
                  Chassis Number
                  <input
                    value={form.chassisNumber}
                    onChange={(event) => {
                      updateField(
                        "chassisNumber",
                        event.target.value.toUpperCase(),
                      );
                      updateField("deliveryDate", "");
                      setChassisLookupError("");
                    }}
                    onBlur={fetchChassisDetails}
                    placeholder="Enter chassis number"
                  />
                  {chassisLookupLoading && (
                    <small>Fetching delivery date...</small>
                  )}
                  {chassisLookupError && (
                    <small style={{ color: "#dc2626" }}>
                      {chassisLookupError}
                    </small>
                  )}
                </label>

                <label>
                  Delivery Date
                  <input
                    type="date"
                    value={form.deliveryDate}
                    readOnly
                    placeholder="Auto fetched from Sales Data"
                  />
                </label>

                <label>
                  Customer Name
                  <input
                    value={form.customerName}
                    onChange={(event) =>
                      updateField("customerName", event.target.value)
                    }
                    placeholder="Customer name"
                  />
                </label>

                <label>
                  Mobile Number
                  <input
                    value={form.mobileNumber}
                    onChange={(event) =>
                      updateField(
                        "mobileNumber",
                        event.target.value.replace(/\D/g, "").slice(0, 10),
                      )
                    }
                    inputMode="numeric"
                    maxLength={10}
                    placeholder="10 digit mobile number"
                  />
                </label>

                <label>
                  Model <b>*</b>
                  <select
                    value={form.model}
                    onChange={(event) =>
                      updateField("model", event.target.value)
                    }
                    required
                  >
                    <option value="">Select Model</option>
                    {models.map((model) => (
                      <option key={model.model_group} value={model.model_group}>
                        {model.model_group}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  Subsegment
                  <input
                    value={selectedSubSegment}
                    readOnly
                    placeholder="Auto matched"
                  />
                </label>

                <label>
                  Service Type
                  <select
                    value={form.serviceType}
                    onChange={(event) =>
                      updateField("serviceType", event.target.value)
                    }
                  >
                    <option value="">Select Service Type</option>
                    {serviceTypes.map((type) => (
                      <option key={type} value={type}>
                        {type}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  Service Adviser
                  <select
                    value={form.serviceAdvisor}
                    onChange={(event) =>
                      updateField("serviceAdvisor", event.target.value)
                    }
                  >
                    <option value="">Select Service Adviser</option>

                    {filteredServiceAdvisers.map((adviser) => (
                      <option key={adviser.id} value={adviser.adviserName}>
                        {adviser.adviserName} ({adviser.branchShort})
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  CXM
                  <select
                    value={form.cxm}
                    onChange={(event) => updateField("cxm", event.target.value)}
                  >
                    <option value="">Select CXM</option>

                    {filteredCxms.map((item) => (
                      <option key={item.id} value={item.cxmName}>
                        {item.cxmName} ({item.branchShort || item.branchName})
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  Appointment / Walking / Breakdown
                  <select
                    value={form.visitType}
                    onChange={(event) =>
                      updateField("visitType", event.target.value)
                    }
                  >
                    <option value="">Select Visit Type</option>
                    {visitTypes.map((type) => (
                      <option key={type} value={type}>
                        {type}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  RO Number
                  <input
                    value={form.roNumber}
                    onChange={(event) =>
                      updateField("roNumber", event.target.value)
                    }
                    placeholder="RO number"
                  />
                </label>

                <label>
                  RO Open Date
                  <input
                    type="date"
                    value={form.roOpenDate}
                    onChange={(event) =>
                      updateField("roOpenDate", event.target.value)
                    }
                  />
                </label>

                <label>
                  RSA Expiry Date
                  <input
                    type="date"
                    value={form.rsaExpiryDate}
                    onChange={(event) =>
                      updateField("rsaExpiryDate", event.target.value)
                    }
                  />
                </label>

                <label>
                  Shield Expiry Date
                  <input
                    type="date"
                    value={form.shieldExpiryDate}
                    onChange={(event) =>
                      updateField("shieldExpiryDate", event.target.value)
                    }
                  />
                </label>

                <label className="wide">
                  Remarks
                  <textarea
                    rows="3"
                    value={form.remarks}
                    onChange={(event) =>
                      updateField("remarks", event.target.value)
                    }
                    placeholder="Enter remarks..."
                  />
                </label>
              </div>
            </div>

            <div className="rd-kit-reception-modal-footer">
              <button
                type="button"
                className="rd-kit-reception-cancel"
                disabled={saving}
                onClick={() => setModalOpen(false)}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rd-kit-reception-save"
                disabled={saving}
              >
                {saving ? (
                  <FiRefreshCw className="rd-kit-reception-spin" />
                ) : (
                  <FiSave />
                )}
                {saving
                  ? "Saving..."
                  : editingRecord
                    ? "Update Record"
                    : "Save Record"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export default ReceptionTracker;
