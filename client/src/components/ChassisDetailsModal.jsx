import { useEffect, useState } from "react";
import {
  FiX,
  FiTruck,
  FiCalendar,
  FiMapPin,
  FiUser,
  FiHash,
  FiRefreshCw,
  FiPhone,
  FiGrid,
  FiFileText,
  FiPhoneCall,
  FiSave,
  FiClock,
  FiAlertCircle,
  FiCheckCircle,
  FiChevronDown,
  FiChevronUp,
  FiEdit2,
  FiActivity,
  FiPlus,
  FiLoader,
} from "react-icons/fi";

import api from "../services/api";
import "./ChassisDetailsModal.css";

const initialCallForm = {
  callStatus: "",
  statusId: "",
  substatusId: "",
  contactDate: "",
  followupDate: "",
  bookingDate: "",
  shieldEndDate: "",
  phoneNumber: "",
  pincode: "",
  customerVoice: "",
};

const initialSalesForm = {
  mobileNumber: "",
  postalCode: "",
};

const initialAddSalesForm = {
  registrationNumber: "",
  deliveryDate: "",
  customerName: "",
  address: "",
  postalCode: "",
  modelGroup: "",
  segment: "",
  saleBranch: "",
  customSaleBranch: "",
};

const KERALA_DISTRICTS = [
  "Thiruvananthapuram",
  "Kollam",
  "Pathanamthitta",
  "Alappuzha",
  "Kottayam",
  "Idukki",
  "Ernakulam",
  "Thrissur",
  "Palakkad",
  "Malappuram",
  "Kozhikode",
  "Wayanad",
  "Kannur",
  "Kasaragod",
  "Other State",
];

function ChassisDetailsModal({ chassisNumber, onClose }) {
  const [record, setRecord] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [statuses, setStatuses] = useState([]);
  const [substatuses, setSubstatuses] = useState([]);
  const [callCase, setCallCase] = useState(null);
  const [history, setHistory] = useState([]);

  const [callLoading, setCallLoading] = useState(false);
  const [savingCall, setSavingCall] = useState(false);
  const [callError, setCallError] = useState("");
  const [callSuccess, setCallSuccess] = useState("");

  const [callForm, setCallForm] = useState(initialCallForm);

  const [editingSalesField, setEditingSalesField] = useState("");
  const [savingSales, setSavingSales] = useState(false);
  const [salesError, setSalesError] = useState("");
  const [salesSuccess, setSalesSuccess] = useState("");
  const [salesForm, setSalesForm] = useState(initialSalesForm);

  // Add missing sales information for service-only chassis
  const [showAddSalesForm, setShowAddSalesForm] = useState(false);
  const [addSalesForm, setAddSalesForm] = useState(initialAddSalesForm);
  const [salesOptions, setSalesOptions] = useState({ models: [], branches: [] });
  const [loadingSalesOptions, setLoadingSalesOptions] = useState(false);
  const [savingNewSales, setSavingNewSales] = useState(false);
  const [pincodeDetails, setPincodeDetails] = useState({ places: "", districts: "" });
  const [lookingUpPincode, setLookingUpPincode] = useState(false);

  const [serviceExpanded, setServiceExpanded] = useState(false);

  const [activeCallSection, setActiveCallSection] = useState("service");

  const [welcomeStatuses, setWelcomeStatuses] = useState([]);
  const [welcomeSubstatuses, setWelcomeSubstatuses] = useState([]);
  const [welcomeCall, setWelcomeCall] = useState(null);
  const [savingWelcome, setSavingWelcome] = useState(false);
  const [welcomeError, setWelcomeError] = useState("");
  const [welcomeSuccess, setWelcomeSuccess] = useState("");

  const [saStatuses, setSAStatuses] = useState([]);
  const [saSubstatuses, setSASubstatuses] = useState([]);
  const [saCall, setSACall] = useState(null);
  const [savingSA, setSavingSA] = useState(false);
  const [saError, setSAError] = useState("");
  const [saSuccess, setSASuccess] = useState("");
  const [saForm, setSAForm] = useState({
    contactDate: "",
    statusId: "",
    substatusId: "",
    followupDate: "",
    bookingDate: "",
    phoneNumber: "",
    pincode: "",
    presentDistrict: "",
    callStatus: "",
    saRemarks: "",
  });

  const [welcomeForm, setWelcomeForm] = useState({
    contactDate: "",
    statusId: "",
    substatusId: "",
    followupDate: "",
    shieldEndDate: "",
    rsaEndDate: "",
    phoneNumber: "",
    pincode: "",
    presentDistrict: "",
    callStatus: "",
    customerVoice: "",
    d1Remarks: "",
  });

  const sales = record?.salesData;
  const services = record?.serviceRecords || [];

  const selectedCaseStatus = statuses.find(
    (item) => String(item.id) === String(callForm.statusId),
  );

  const selectedCaseSubstatus = substatuses.find(
    (item) => String(item.id) === String(callForm.substatusId),
  );

  const statusName = selectedCaseStatus?.status_name?.trim().toLowerCase();

  const substatusName = selectedCaseSubstatus?.substatus_name
    ?.trim()
    .toLowerCase();

  const showBookingDate =
    ["customer interested", "customer intrested"].includes(statusName) &&
    ["booking received", "booking recieved"].includes(substatusName);

  // --------------------------------------------------
  // LOAD CHASSIS DETAILS
  // --------------------------------------------------

  useEffect(() => {
    if (!chassisNumber) return;

    let active = true;

    const fetchDetails = async () => {
      try {
        setLoading(true);
        setError("");
        setRecord(null);

        const response = await api.get(
          `/chassis-master/${encodeURIComponent(chassisNumber)}`,
        );

        if (!active) return;

        const loadedRecord = response.data.record;

        setRecord(loadedRecord);

        setSalesForm({
          mobileNumber: loadedRecord.salesData?.mobileNumber || "",
          postalCode: loadedRecord.salesData?.postalCode || "",
        });

        setEditingSalesField("");
        setSalesError("");
        setSalesSuccess("");
      } catch (err) {
        if (active) {
          setError(
            err.response?.data?.message || "Unable to load chassis details",
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    fetchDetails();

    return () => {
      active = false;
    };
  }, [chassisNumber]);

  // --------------------------------------------------
  // LOAD CALL SECTION
  // --------------------------------------------------

  useEffect(() => {
    if (!chassisNumber) return;

    let active = true;

    const loadCallSection = async () => {
      try {
        setCallLoading(true);
        setCallError("");
        setCallSuccess("");

        setStatuses([]);
        setSubstatuses([]);
        setCallCase(null);
        setHistory([]);
        setCallForm(initialCallForm);

        // Reset Welcome Call data when switching to another chassis
        setWelcomeStatuses([]);
        setWelcomeSubstatuses([]);
        setWelcomeCall(null);
        setWelcomeForm({
          contactDate: "",
          statusId: "",
          substatusId: "",
          followupDate: "",
          phoneNumber: "",
          pincode: "",
          presentDistrict: "",
          callStatus: "Feedback",
          customerVoice: "",
          d1Remarks: "",
        });
        setWelcomeError("");
        setWelcomeSuccess("");
        setSAStatuses([]);
        setSASubstatuses([]);
        setSACall(null);
        setSAForm({
          contactDate: "",
          statusId: "",
          substatusId: "",
          followupDate: "",
          bookingDate: "",
          phoneNumber: "",
          pincode: "",
          presentDistrict: "",
          callStatus: "",
          saRemarks: "",
        });
        setSAError("");
        setSASuccess("");
        setActiveCallSection("service");

        const encodedChassis = encodeURIComponent(chassisNumber);

        const [statusResponse, caseResponse, historyResponse] =
          await Promise.all([
            api.get("/call-section/statuses"),
            api.get(`/call-section/${encodedChassis}`),
            api.get(`/call-section/${encodedChassis}/history`),
          ]);

        if (!active) return;

        const statusList = statusResponse.data.statuses || [];
        const currentCase = caseResponse.data.callCase;

        setStatuses(statusList);
        setCallCase(currentCase);
        setHistory(historyResponse.data.history || []);

        const selectedStatusId = currentCase?.status_id
          ? String(currentCase.status_id)
          : "";

        const selectedSubstatusId = currentCase?.substatus_id
          ? String(currentCase.substatus_id)
          : "";

        setCallForm({
          callStatus: currentCase?.call_status || "",
          statusId: selectedStatusId,
          substatusId: selectedSubstatusId,
          contactDate: currentCase?.contact_date || "",
          followupDate: currentCase?.followup_date || "",
          shieldEndDate: currentCase?.shield_end_date || "",
          bookingDate: currentCase?.booking_date || "",
          phoneNumber: currentCase?.phone_number || "",
          pincode: currentCase?.pincode || "",
          customerVoice: currentCase?.customer_voice || "",
        });

        if (selectedStatusId) {
          const subResponse = await api.get(
            `/call-section/statuses/${selectedStatusId}/substatuses`,
          );

          if (active) {
            setSubstatuses(subResponse.data.substatuses || []);
          }
        } else {
          setSubstatuses([]);
        }

        const [welcomeStatusResponse, welcomeResponse] = await Promise.all([
          api.get("/call-section/welcome/statuses"),
          api.get(`/call-section/welcome/${encodedChassis}`),
        ]);

        if (!active) return;

        const welcomeStatusList = welcomeStatusResponse.data.statuses || [];
        const currentWelcome = welcomeResponse.data.welcomeCall;

        setWelcomeStatuses(welcomeStatusList);
        setWelcomeCall(currentWelcome);

        if (currentWelcome) {
          const selectedWelcomeStatus = String(currentWelcome?.status_id || "");

          setWelcomeForm({
            contactDate: currentWelcome?.contact_date || "",
            statusId: selectedWelcomeStatus,
            substatusId: String(currentWelcome?.substatus_id || ""),
            followupDate: currentWelcome?.followup_date || "",
            shieldEndDate: currentWelcome?.shield_end_date || "",
            rsaEndDate: currentWelcome?.rsa_end_date || "",
            phoneNumber: currentWelcome?.phone_number || "",
            pincode: currentWelcome?.pincode || "",
            presentDistrict: currentWelcome?.present_district || "",
            callStatus: currentWelcome?.call_status || "",
            customerVoice: currentWelcome?.customer_voice || "",

            // Use the saved Welcome Call remark.
            // The separate useEffect initializes from Sales Information if empty.
            d1Remarks: currentWelcome?.d1_remarks ?? "",
          });

          if (selectedWelcomeStatus) {
            const response = await api.get(
              `/call-section/welcome/statuses/${selectedWelcomeStatus}/substatuses`,
            );

            if (!active) return;
            setWelcomeSubstatuses(response.data.substatuses || []);
          }
        }

        const [saStatusResponse, saResponse] = await Promise.all([
          api.get("/call-section/sa/statuses"),
          api.get(`/call-section/sa/${encodedChassis}`),
        ]);
        if (!active) return;
        const saStatusList = saStatusResponse.data.statuses || [];
        const currentSA = saResponse.data.saCall;
        setSAStatuses(saStatusList);
        setSACall(currentSA);
        if (currentSA) {
          const selectedSAStatus = String(currentSA.status_id || "");
          setSAForm({
            contactDate: currentSA.contact_date || "",
            statusId: selectedSAStatus,
            substatusId: String(currentSA.substatus_id || ""),
            followupDate: currentSA.followup_date || "",
            bookingDate: currentSA.booking_date || "",
            phoneNumber: currentSA.phone_number || "",
            pincode: currentSA.pincode || "",
            presentDistrict: currentSA.present_district || "",
            callStatus: currentSA.call_status || "",
            saRemarks: currentSA.sa_remarks || "",
          });
          if (selectedSAStatus) {
            const saSubResponse = await api.get(
              `/call-section/sa/statuses/${selectedSAStatus}/substatuses`,
            );
            if (!active) return;
            setSASubstatuses(saSubResponse.data.substatuses || []);
          }
        }
      } catch (err) {
        if (active) {
          setCallError(
            err.response?.data?.message ||
              "Unable to load Call Section information",
          );
        }
      } finally {
        if (active) setCallLoading(false);
      }
    };

    loadCallSection();

    return () => {
      active = false;
    };
  }, [chassisNumber]);

  // Initialize Welcome Call D+1 Remarks from Sales Information
  // only when no Welcome Call remark has been saved.
  useEffect(() => {
    if (!record) return;

    const savedWelcomeRemarks = welcomeCall?.d1_remarks;

    if (savedWelcomeRemarks && savedWelcomeRemarks.trim()) {
      return;
    }

    const salesRemarks = record.salesData?.d1Remarks || "";

    if (salesRemarks) {
      setWelcomeForm((prev) => ({
        ...prev,
        d1Remarks: salesRemarks,
      }));
    }
  }, [record, welcomeCall]);

  // --------------------------------------------------
  // ESCAPE TO CLOSE
  // --------------------------------------------------

  useEffect(() => {
    const handleEscape = (e) => {
      if (e.key === "Escape") onClose();
    };

    document.addEventListener("keydown", handleEscape);

    return () => {
      document.removeEventListener("keydown", handleEscape);
    };
  }, [onClose]);

  // --------------------------------------------------
  // DATE HELPERS
  // --------------------------------------------------

  const formatDate = (date) => {
    if (!date) return "—";

    const dateString = String(date).trim();

    // SQL DATE returned directly as YYYY-MM-DD
    const dateOnlyMatch = dateString.match(/^(\d{4})-(\d{2})-(\d{2})$/);

    if (dateOnlyMatch) {
      const [, year, month, day] = dateOnlyMatch;
      return `${day}/${month}/${year}`;
    }

    // ISO timestamp: display using Indian timezone
    const parsedDate = new Date(dateString);

    if (Number.isNaN(parsedDate.getTime())) return "—";

    return new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    }).format(parsedDate);
  };

  const formatDateTime = (date) => {
    if (!date) return "—";

    const parsed = new Date(date);

    if (Number.isNaN(parsed.getTime())) return "—";

    return parsed.toLocaleString("en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
    });
  };

  // --------------------------------------------------
  // SALES CONTACT EDITING
  // --------------------------------------------------

  const handleSalesChange = (e) => {
    const { name, value } = e.target;

    setSalesForm((prev) => ({
      ...prev,
      [name]: value
        .replace(/\D/g, "")
        .slice(0, name === "mobileNumber" ? 10 : 6),
    }));

    setSalesError("");
    setSalesSuccess("");
  };

  const startSalesEdit = (field) => {
    setSalesForm({
      mobileNumber: sales?.mobileNumber || "",
      postalCode: sales?.postalCode || "",
    });

    setEditingSalesField(field);
    setSalesError("");
    setSalesSuccess("");
  };

  const cancelSalesEdit = () => {
    setSalesForm({
      mobileNumber: sales?.mobileNumber || "",
      postalCode: sales?.postalCode || "",
    });

    setEditingSalesField("");
    setSalesError("");
    setSalesSuccess("");
  };

  const handleSaveSales = async () => {
    if (!/^\d{10}$/.test(salesForm.mobileNumber)) {
      setSalesError("Enter a valid 10-digit mobile number");
      return;
    }

    if (!/^\d{6}$/.test(salesForm.postalCode)) {
      setSalesError("Enter a valid 6-digit PIN code");
      return;
    }

    try {
      setSavingSales(true);
      setSalesError("");
      setSalesSuccess("");

      await api.put(
        `/chassis-master/${encodeURIComponent(chassisNumber)}/sales-contact`,
        salesForm,
      );

      const response = await api.get(
        `/chassis-master/${encodeURIComponent(chassisNumber)}`,
      );

      setRecord(response.data.record);

      setSalesForm({
        mobileNumber: response.data.record.salesData?.mobileNumber || "",
        postalCode: response.data.record.salesData?.postalCode || "",
      });

      setEditingSalesField("");
      setSalesSuccess("Sales details updated successfully");
    } catch (err) {
      setSalesError(
        err.response?.data?.message || "Unable to update sales details",
      );
    } finally {
      setSavingSales(false);
    }
  };

  // --------------------------------------------------
  // ADD MISSING SALES INFORMATION
  // --------------------------------------------------

  const openAddSalesForm = async () => {
    setAddSalesForm(initialAddSalesForm);
    setPincodeDetails({ places: "", districts: "" });
    setSalesError("");
    setSalesSuccess("");
    setShowAddSalesForm(true);

    try {
      setLoadingSalesOptions(true);
      const { data } = await api.get("/chassis-master/create-options");
      setSalesOptions({
        models: data.models || [],
        branches: data.branches || [],
      });
    } catch (err) {
      setSalesError(err.response?.data?.message || "Unable to load sales form options");
    } finally {
      setLoadingSalesOptions(false);
    }
  };

  const handleAddSalesChange = async (e) => {
    const { name, value } = e.target;

    if (name === "postalCode") {
      const postalCode = value.replace(/\D/g, "").slice(0, 6);
      setAddSalesForm((prev) => ({ ...prev, postalCode }));
      setPincodeDetails({ places: "", districts: "" });
      setSalesError("");

      if (postalCode.length === 6) {
        try {
          setLookingUpPincode(true);
          const { data } = await api.get(`/chassis-master/pincode/${postalCode}`);
          setPincodeDetails({
            places: data.places || "",
            districts: data.districts || "",
          });
        } catch (err) {
          setSalesError(err.response?.data?.message || "PIN code not found");
        } finally {
          setLookingUpPincode(false);
        }
      }
      return;
    }

    setAddSalesForm((prev) => {
      const next = { ...prev, [name]: value };
      if (name === "modelGroup") {
        const selected = salesOptions.models.find(
          (model) => model.model_group === value,
        );
        next.segment = selected?.sub_segment || "";
      }
      if (name === "saleBranch" && value !== "Other") {
        next.customSaleBranch = "";
      }
      return next;
    });
    setSalesError("");
  };

  const handleAddSalesSubmit = async (e) => {
    e.preventDefault();
    setSalesError("");
    setSalesSuccess("");

    if (!/^\d{6}$/.test(addSalesForm.postalCode)) {
      setSalesError("Enter a valid 6-digit PIN code");
      return;
    }

    if (!pincodeDetails.places || !pincodeDetails.districts) {
      setSalesError("Enter a valid PIN code and wait for place/district lookup");
      return;
    }

    if (addSalesForm.saleBranch === "Other" && !addSalesForm.customSaleBranch.trim()) {
      setSalesError("Enter the other branch name");
      return;
    }

    try {
      setSavingNewSales(true);
      const payload = {
        ...addSalesForm,
        saleBranch:
          addSalesForm.saleBranch === "Other"
            ? addSalesForm.customSaleBranch.trim()
            : addSalesForm.saleBranch,
      };

      await api.post(
        `/chassis-master/${encodeURIComponent(chassisNumber)}/sales-info`,
        payload,
      );

      const response = await api.get(
        `/chassis-master/${encodeURIComponent(chassisNumber)}`,
      );
      setRecord(response.data.record);
      setShowAddSalesForm(false);
      setAddSalesForm(initialAddSalesForm);
      setSalesSuccess("Sales information added successfully");
    } catch (err) {
      setSalesError(err.response?.data?.message || "Unable to add sales information");
    } finally {
      setSavingNewSales(false);
    }
  };

  // --------------------------------------------------
  // CALL FORM
  // --------------------------------------------------

  const handleCallChange = (e) => {
    const { name, value } = e.target;

    const cleanValue =
      name === "phoneNumber"
        ? value.replace(/\D/g, "").slice(0, 10)
        : name === "pincode"
          ? value.replace(/\D/g, "").slice(0, 6)
          : value;

    setCallForm((prev) => {
      const updated = {
        ...prev,
        [name]: cleanValue,
      };

      if (name === "substatusId") {
        const selected = substatuses.find(
          (item) => String(item.id) === String(value),
        );

        const substatusName = selected?.substatus_name?.trim().toLowerCase();

        const statusName = statuses
          .find((item) => String(item.id) === String(prev.statusId))
          ?.status_name?.trim()
          .toLowerCase();

        const eligible =
          statusName === "customer interested" &&
          ["booking received", "booking recieved"].includes(substatusName);

        if (!eligible) {
          updated.bookingDate = "";
        }
      }

      return updated;
    });

    setCallError("");
    setCallSuccess("");
  };

  // CASE STATUS AND DYNAMIC SUBSTATUS

  const handleStatusChange = async (e) => {
    const statusId = e.target.value;

    setCallForm((prev) => ({
      ...prev,
      statusId,
      substatusId: "",
      bookingDate: "",
    }));

    setSubstatuses([]);
    setCallError("");
    setCallSuccess("");

    if (!statusId) return;

    try {
      const response = await api.get(
        `/call-section/statuses/${statusId}/substatuses`,
      );

      setSubstatuses(response.data.substatuses || []);
    } catch (err) {
      setCallError(err.response?.data?.message || "Unable to load substatuses");
    }
  };

  const handleWelcomeChange = (e) => {
    const { name, value } = e.target;

    const cleanValue =
      name === "phoneNumber"
        ? value.replace(/\D/g, "").slice(0, 10)
        : name === "pincode"
          ? value.replace(/\D/g, "").slice(0, 6)
          : value;

    setWelcomeForm((prev) => ({
      ...prev,
      [name]: cleanValue,
    }));

    setWelcomeError("");
    setWelcomeSuccess("");
  };

  const handleWelcomeStatusChange = async (e) => {
    const statusId = e.target.value;

    setWelcomeForm((prev) => ({
      ...prev,
      statusId,
      substatusId: "",
    }));

    setWelcomeSubstatuses([]);
    setWelcomeError("");

    if (!statusId) return;

    try {
      const response = await api.get(
        `/call-section/welcome/statuses/${statusId}/substatuses`,
      );

      setWelcomeSubstatuses(response.data.substatuses || []);
    } catch (err) {
      setWelcomeError(
        err.response?.data?.message || "Unable to load Welcome Substatuses",
      );
    }
  };

  const handleSAChange = (e) => {
    const { name, value } = e.target;
    const cleanValue =
      name === "phoneNumber"
        ? value.replace(/\D/g, "").slice(0, 10)
        : name === "pincode"
          ? value.replace(/\D/g, "").slice(0, 6)
          : value;
    setSAForm((prev) => ({ ...prev, [name]: cleanValue }));
    setSAError("");
    setSASuccess("");
  };

  const handleSAStatusChange = async (e) => {
    const statusId = e.target.value;
    setSAForm((prev) => ({ ...prev, statusId, substatusId: "" }));
    setSASubstatuses([]);
    setSAError("");
    if (!statusId) return;
    try {
      const response = await api.get(
        `/call-section/sa/statuses/${statusId}/substatuses`,
      );
      setSASubstatuses(response.data.substatuses || []);
    } catch (err) {
      setSAError(
        err.response?.data?.message || "Unable to load SA substatuses",
      );
    }
  };

  const handleSaveSA = async (e) => {
    e.preventDefault();
    if (saForm.callStatus === "Follow-up" && !saForm.followupDate) {
      setSAError("Please select a Follow-up Date.");
      return;
    }
    try {
      setSavingSA(true);
      setSAError("");
      setSASuccess("");
      const encodedChassis = encodeURIComponent(chassisNumber);
      await api.put(`/call-section/sa/${encodedChassis}`, {
        ...saForm,
        statusId: saForm.statusId || null,
        substatusId: saForm.substatusId || null,
        contactDate: saForm.contactDate || null,
        followupDate: saForm.followupDate || null,
        bookingDate: saForm.bookingDate || null,
      });
      const [saResponse, historyResponse] = await Promise.all([
        api.get(`/call-section/sa/${encodedChassis}`),
        api.get(`/call-section/${encodedChassis}/history`),
      ]);
      setSACall(saResponse.data.saCall);
      setHistory(historyResponse.data.history || []);
      setSASuccess("SA Call saved successfully");
    } catch (err) {
      setSAError(err.response?.data?.message || "Unable to save SA Call");
    } finally {
      setSavingSA(false);
    }
  };

  const handleSaveWelcome = async (e) => {
    e.preventDefault();

    if (welcomeForm.callStatus === "Follow-up" && !welcomeForm.followupDate) {
      setWelcomeError("Please select a Follow-up Date.");
      return;
    }

    try {
      setSavingWelcome(true);
      setWelcomeError("");
      setWelcomeSuccess("");

      const encodedChassis = encodeURIComponent(chassisNumber);

      await api.put(`/call-section/welcome/${encodedChassis}`, {
        ...welcomeForm,
        statusId: welcomeForm.statusId || null,
        substatusId: welcomeForm.substatusId || null,
        contactDate: welcomeForm.contactDate || null,
        followupDate: welcomeForm.followupDate || null,

        shieldEndDate: welcomeForm.shieldEndDate || null,
        rsaEndDate: welcomeForm.rsaEndDate || null,
      });

      const response = await api.get(`/call-section/welcome/${encodedChassis}`);

      setWelcomeCall(response.data.welcomeCall);
      setWelcomeSuccess("Welcome Call saved successfully");

      const historyResponse = await api.get(
        `/call-section/${encodedChassis}/history`,
      );

      setHistory(historyResponse.data.history || []);
    } catch (err) {
      setWelcomeError(
        err.response?.data?.message || "Unable to save Welcome Call",
      );
    } finally {
      setSavingWelcome(false);
    }
  };

  // SAVE CALL DETAILS

  const handleSaveCall = async (e) => {
    e.preventDefault();
    if (callForm.callStatus === "Follow-up" && !callForm.followupDate) {
      setCallError("Please select a Follow-up Date.");
      return;
    }

    try {
      setSavingCall(true);
      setCallError("");
      setCallSuccess("");

      const payload = {
        callStatus: callForm.callStatus || null,
        statusId: callForm.statusId || null,
        substatusId: callForm.substatusId || null,
        contactDate: callForm.contactDate || null,
        followupDate: callForm.followupDate || null,
        bookingDate: showBookingDate ? callForm.bookingDate || null : null,

        shieldEndDate: callForm.shieldEndDate || null,

        phoneNumber: callForm.phoneNumber,
        pincode: callForm.pincode,
        customerVoice: callForm.customerVoice,
      };

      const encodedChassis = encodeURIComponent(chassisNumber);

      await api.put(`/call-section/${encodedChassis}`, payload);

      setCallSuccess("Call details saved successfully");

      const [caseResponse, historyResponse] = await Promise.all([
        api.get(`/call-section/${encodedChassis}`),
        api.get(`/call-section/${encodedChassis}/history`),
      ]);

      setCallCase(caseResponse.data.callCase);
      setHistory(historyResponse.data.history || []);
    } catch (err) {
      setCallError(
        err.response?.data?.message || "Unable to save call details",
      );
    } finally {
      setSavingCall(false);
    }
  };

  const welcomeFeedbackFields = [
    { key: "d1Remarks", snake: "d1_remarks", label: "D+1 Remarks" },
    { key: "deliveryTime", snake: "delivery_time", label: "Delivery Time" },
    { key: "ceremony", snake: "ceremony", label: "Ceremony" },
    {
      key: "vehicleCleanness",
      snake: "vehicle_cleanness",
      label: "Vehicle Cleanness",
    },
    {
      key: "vehicleCondition",
      snake: "vehicle_condition",
      label: "Vehicle Condition",
    },
    {
      key: "featureExplanation",
      snake: "feature_explanation",
      label: "Feature Explanation",
    },
    {
      key: "homeInstallation",
      snake: "home_installation",
      label: "Home Installation",
    },
    { key: "eramConnect", snake: "eram_connect", label: "Eram Connect" },
    {
      key: "serviceBooking",
      snake: "service_booking",
      label: "Service Booking",
    },
    {
      key: "permanentReg",
      snake: "permanent_reg",
      label: "Permanent Registration",
    },
    {
      key: "accessoriesStatus",
      snake: "accessories_status",
      label: "Accessories Status",
    },
    { key: "shieldStatus", snake: "shield_status", label: "Shield Status" },
    { key: "rsaStatus", snake: "rsa_status", label: "RSA Status" },
    {
      key: "documentHandover",
      snake: "document_handover",
      label: "Document Handover",
    },
    { key: "refundStatus", snake: "refund_status", label: "Refund Status" },
    {
      key: "connectivityApp",
      snake: "connectivity_app",
      label: "Connectivity App",
    },
    {
      key: "overallSatisfaction",
      snake: "overall_satisfaction",
      label: "Overall Satisfaction",
    },
  ];

  const getFeedbackValue = (field) => {
    const value = sales?.[field.key] ?? sales?.[field.snake];

    return value === null || value === undefined || String(value).trim() === ""
      ? "—"
      : String(value);
  };

  if (!chassisNumber) return null;

  // --------------------------------------------------
  // REUSABLE INFORMATION TILE
  // --------------------------------------------------

  const InfoTile = ({ icon, label, value, children }) => (
    <div className="rd-k44-info-tile">
      <div className="rd-k44-tile-icon">{icon}</div>

      <div className="rd-k44-tile-content">
        <span>{label}</span>

        {children || (
          <strong title={String(value ?? "")}>{value || "—"}</strong>
        )}
      </div>
    </div>
  );

  // --------------------------------------------------
  // EDITABLE SALES TILE
  // --------------------------------------------------

  const EditableSalesTile = ({ icon, label, field, maxLength, value }) => {
    const isEditing = editingSalesField === field;

    return (
      <InfoTile icon={icon} label={label}>
        {isEditing ? (
          <div className="rd-k44-inline-edit">
            <input
              className="rd-k44-inline-input"
              type="text"
              name={field}
              inputMode="numeric"
              maxLength={maxLength}
              value={salesForm[field]}
              onChange={handleSalesChange}
              autoFocus
            />

            <button
              type="button"
              className="rd-k44-inline-action save"
              onClick={handleSaveSales}
              disabled={savingSales}
              title="Save"
            >
              {savingSales ? (
                <FiRefreshCw className="rd-k44-spin" />
              ) : (
                <FiCheckCircle />
              )}
            </button>

            <button
              type="button"
              className="rd-k44-inline-action cancel"
              onClick={cancelSalesEdit}
              disabled={savingSales}
              title="Cancel"
            >
              <FiX />
            </button>
          </div>
        ) : (
          <div className="rd-k44-sales-value">
            <strong title={value || ""}>{value || "—"}</strong>

            <button
              type="button"
              className="rd-k44-inline-action edit"
              onClick={() => startSalesEdit(field)}
              title={`Edit ${label}`}
            >
              <FiEdit2 />
            </button>
          </div>
        )}
      </InfoTile>
    );
  };

  // --------------------------------------------------
  // OLD / NEW HISTORY VALUE
  // --------------------------------------------------

  const HistoryChange = ({ oldValue, newValue }) => (
    <div className="rd-k44-history-change">
      {oldValue ? (
        <>
          <span className="old">{oldValue}</span>
          <span className="arrow">→</span>
        </>
      ) : null}

      <strong>{newValue || "—"}</strong>
    </div>
  );

  // --------------------------------------------------
  // MAIN UI
  // --------------------------------------------------

  return (
    <div className="rd-k44-overlay" onClick={onClose}>
      <div
        className="rd-k44-modal"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Chassis details"
      >
        {/* HEADER */}

        <header className="rd-k44-header">
          <div className="rd-k44-header-left">
            <div className="rd-k44-header-icon">
              <FiTruck />
            </div>

            <div className="rd-k44-header-text">
              <h2>Chassis Details</h2>
              <p>{chassisNumber}</p>
            </div>
          </div>

          <div className="rd-k44-header-right">
            {record && (
              <span className="rd-k44-header-meta">
                <FiActivity />
                {record.serviceCount ?? services.length} SERVICE RECORDS
              </span>
            )}

            <button
              type="button"
              className="rd-k44-close"
              onClick={onClose}
              title="Close"
              aria-label="Close modal"
            >
              <FiX />
            </button>
          </div>
        </header>

        {/* MAIN CONTENT */}

        <main className="rd-k44-content">
          {loading ? (
            <div className="rd-k44-state">
              <FiRefreshCw className="rd-k44-spin" />
              <span>Loading chassis information...</span>
            </div>
          ) : error ? (
            <div className="rd-k44-error">
              <FiAlertCircle />
              <span>{error}</span>
            </div>
          ) : record ? (
            <div className="rd-k44-dashboard">
              {/* SALES INFORMATION */}

              <section className="rd-k44-section rd-k44-sales-section">
                <div className="rd-k44-section-heading">
                  <div>
                    <h3>
                      <FiTruck />
                      Sales Information
                    </h3>
                    <p>Vehicle and customer details</p>
                  </div>

                  <span className="rd-k44-section-tag">
                    {sales ? "SALES DATA AVAILABLE" : "SERVICE ONLY"}
                  </span>
                </div>

                {salesError && (
                  <div className="rd-k44-sales-message error">
                    <FiAlertCircle />
                    {salesError}
                  </div>
                )}

                {salesSuccess && (
                  <div className="rd-k44-sales-message success">
                    <FiCheckCircle />
                    {salesSuccess}
                  </div>
                )}

                {sales ? (
                  <div className="rd-k44-sales-grid">
                    <InfoTile
                      icon={<FiHash />}
                      label="Chassis Number"
                      value={record.chassisNumber}
                    />

                    <InfoTile
                      icon={<FiUser />}
                      label="Customer Name"
                      value={sales.customerName}
                    />

                    <InfoTile
                      icon={<FiGrid />}
                      label="Model"
                      value={sales.modelGroup}
                    />

                    <InfoTile
                      icon={<FiMapPin />}
                      label="Sale Branch"
                      value={sales.saleBranch}
                    />

                    <InfoTile
                      icon={<FiCalendar />}
                      label="Delivery Date"
                      value={formatDate(sales.deliveryDate)}
                    />

                    <InfoTile
                      icon={<FiFileText />}
                      label="Registration Number"
                      value={
                        sales.registrationNumber ||
                        services.find((s) => s.registrationNumber)
                          ?.registrationNumber ||
                        "—"
                      }
                    />

                    <EditableSalesTile
                      icon={<FiPhone />}
                      label="Mobile Number"
                      field="mobileNumber"
                      maxLength={10}
                      value={sales.mobileNumber}
                    />

                    <EditableSalesTile
                      icon={<FiMapPin />}
                      label="PIN Code"
                      field="postalCode"
                      maxLength={6}
                      value={sales.postalCode}
                    />

                    <InfoTile
                      icon={<FiMapPin />}
                      label="Place / District"
                      value={[record.place, record.district]
                        .filter(Boolean)
                        .join(" / ")}
                    />

                    <InfoTile
                      icon={<FiGrid />}
                      label="Segment"
                      value={record.segment}
                    />
                  </div>
                ) : (
                  <div className="rd-k44-add-sales-wrapper">
                    {!showAddSalesForm ? (
                      <div className="rd-k44-empty">
                        <p>
                          This chassis exists in Service Data but does not have a
                          matching Sales Data record.
                        </p>
                        <button
                          type="button"
                          className="rd-k44-add-sales-button"
                          onClick={openAddSalesForm}
                        >
                          <FiPlus /> Add Sales Information
                        </button>
                      </div>
                    ) : loadingSalesOptions ? (
                      <div className="rd-k44-state rd-k44-add-sales-loading">
                        <FiLoader className="rd-k44-spin" /> Loading form options...
                      </div>
                    ) : (
                      <form className="rd-k44-add-sales-form" onSubmit={handleAddSalesSubmit}>
                        <div className="rd-k44-add-sales-heading">
                          <div>
                            <h4>Add Missing Sales Information</h4>
                            <p>Enter the sales details for this chassis</p>
                          </div>
                          <button
                            type="button"
                            className="rd-k44-inline-action cancel"
                            onClick={() => setShowAddSalesForm(false)}
                            aria-label="Close add sales form"
                          >
                            <FiX />
                          </button>
                        </div>

                        <div className="rd-k44-add-sales-grid">
                          <div className="rd-k44-field">
                            <label htmlFor="rdAddRegistration">Registration Number *</label>
                            <input id="rdAddRegistration" name="registrationNumber" value={addSalesForm.registrationNumber} onChange={handleAddSalesChange} maxLength={30} placeholder="Enter registration number" required />
                          </div>
                          <div className="rd-k44-field">
                            <label htmlFor="rdAddDeliveryDate">Delivery Date *</label>
                            <input id="rdAddDeliveryDate" type="date" name="deliveryDate" value={addSalesForm.deliveryDate} onChange={handleAddSalesChange} required />
                          </div>
                          <div className="rd-k44-field">
                            <label htmlFor="rdAddCustomer">Customer Name *</label>
                            <input id="rdAddCustomer" name="customerName" value={addSalesForm.customerName} onChange={handleAddSalesChange} placeholder="Enter customer name" required />
                          </div>
                          <div className="rd-k44-field">
                            <label htmlFor="rdAddModel">Model *</label>
                            <select id="rdAddModel" name="modelGroup" value={addSalesForm.modelGroup} onChange={handleAddSalesChange} required>
                              <option value="">Select model</option>
                              {salesOptions.models.map((model) => (
                                <option key={model.id} value={model.model_group}>{model.model_group}</option>
                              ))}
                            </select>
                          </div>
                          <div className="rd-k44-field">
                            <label htmlFor="rdAddSegment">Segment</label>
                            <input id="rdAddSegment" value={addSalesForm.segment} readOnly placeholder="Auto populated" />
                          </div>
                          <div className="rd-k44-field">
                            <label htmlFor="rdAddBranch">Sale Branch *</label>
                            <select id="rdAddBranch" name="saleBranch" value={addSalesForm.saleBranch} onChange={handleAddSalesChange} required>
                              <option value="">Select branch</option>
                              {salesOptions.branches.map((branch) => (
                                <option key={branch} value={branch}>{branch}</option>
                              ))}
                              <option value="Other">Other</option>
                            </select>
                          </div>
                          {addSalesForm.saleBranch === "Other" && (
                            <div className="rd-k44-field">
                              <label htmlFor="rdAddOtherBranch">Other Branch *</label>
                              <input id="rdAddOtherBranch" name="customSaleBranch" value={addSalesForm.customSaleBranch} onChange={handleAddSalesChange} placeholder="Enter branch name" required />
                            </div>
                          )}
                          <div className="rd-k44-field">
                            <label htmlFor="rdAddPincode">PIN Code *</label>
                            <input id="rdAddPincode" name="postalCode" value={addSalesForm.postalCode} onChange={handleAddSalesChange} inputMode="numeric" maxLength={6} placeholder="6-digit PIN code" required />
                            {lookingUpPincode && <small className="rd-k44-pincode-hint">Looking up PIN code...</small>}
                          </div>
                          <div className="rd-k44-field">
                            <label htmlFor="rdAddPlace">Place</label>
                            <input id="rdAddPlace" value={pincodeDetails.places} readOnly placeholder="Auto populated from PIN" />
                          </div>
                          <div className="rd-k44-field">
                            <label htmlFor="rdAddDistrict">District</label>
                            <input id="rdAddDistrict" value={pincodeDetails.districts} readOnly placeholder="Auto populated from PIN" />
                          </div>
                          <div className="rd-k44-field rd-k44-add-address">
                            <label htmlFor="rdAddAddress">Address</label>
                            <textarea id="rdAddAddress" name="address" value={addSalesForm.address} onChange={handleAddSalesChange} rows={2} placeholder="Enter customer address" />
                          </div>
                        </div>

                        {salesError && (
                          <div className="rd-k44-sales-message error">
                            <FiAlertCircle /> <span>{salesError}</span>
                          </div>
                        )}
                        <div className="rd-k44-add-sales-actions">
                          <button type="button" className="rd-k44-add-sales-cancel" onClick={() => setShowAddSalesForm(false)} disabled={savingNewSales}>Cancel</button>
                          <button type="submit" className="rd-k44-add-sales-save" disabled={savingNewSales || lookingUpPincode}>
                            {savingNewSales ? <FiLoader className="rd-k44-spin" /> : <FiSave />}
                            {savingNewSales ? "Saving..." : "Save Sales Information"}
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                )}
              </section>

              {/* CALL DETAILS */}

              {callLoading ? (
                <div className="rd-k44-state rd-k44-call-loading">
                  <FiRefreshCw className="rd-k44-spin" />
                  <span>Loading Call Section...</span>
                </div>
              ) : (
                <>
                  <section className="rd-k44-section rd-k44-call-section">
                    <div className="rd-k44-section-heading">
                      <div>
                        <h3>
                          <FiPhoneCall />
                          Customer Call Details
                        </h3>
                        <p>Update customer status and follow-up information</p>
                      </div>

                      <span className="rd-k44-section-tag">
                        {callCase ? "EXISTING CASE" : "NEW CASE"}
                      </span>
                    </div>

                    <div
                      className="rd-k44-call-switch"
                      role="tablist"
                      aria-label="Call type"
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={activeCallSection === "service"}
                        className={
                          activeCallSection === "service" ? "active" : ""
                        }
                        onClick={() => setActiveCallSection("service")}
                      >
                        <FiPhoneCall /> Service Call
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={activeCallSection === "welcome"}
                        className={
                          activeCallSection === "welcome" ? "active" : ""
                        }
                        onClick={() => setActiveCallSection("welcome")}
                      >
                        <FiUser /> Welcome Call
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={activeCallSection === "sa"}
                        className={activeCallSection === "sa" ? "active" : ""}
                        onClick={() => setActiveCallSection("sa")}
                      >
                        <FiActivity /> SA Call
                      </button>
                    </div>

                    {activeCallSection === "sa" ? (
                      <form
                        className="rd-k44-call-form"
                        onSubmit={handleSaveSA}
                      >
                        <div className="rd-k44-call-grid">
                          <div className="rd-k44-field">
                            <label htmlFor="rdSAContactDate">
                              Contact Date
                            </label>
                            <input
                              id="rdSAContactDate"
                              type="date"
                              name="contactDate"
                              value={saForm.contactDate}
                              onChange={handleSAChange}
                              required
                            />
                          </div>
                          <div className="rd-k44-field">
                            <label htmlFor="rdSAStatus">SA Status</label>
                            <select
                              id="rdSAStatus"
                              name="statusId"
                              value={saForm.statusId}
                              onChange={handleSAStatusChange}
                            >
                              <option value="">Select SA status</option>
                              {saStatuses.map((status) => (
                                <option key={status.id} value={status.id}>
                                  {status.status_name}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="rd-k44-field">
                            <label htmlFor="rdSASubstatus">SA Substatus</label>
                            <select
                              id="rdSASubstatus"
                              name="substatusId"
                              value={saForm.substatusId}
                              onChange={handleSAChange}
                              disabled={!saForm.statusId}
                            >
                              <option value="">
                                {saForm.statusId
                                  ? "Select SA substatus"
                                  : "Select status first"}
                              </option>
                              {saSubstatuses.map((substatus) => (
                                <option key={substatus.id} value={substatus.id}>
                                  {substatus.substatus_name}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="rd-k44-field">
                            <label htmlFor="rdSAFollowupDate">
                              Follow-up Date
                              {saForm.callStatus === "Follow-up" && (
                                <span style={{ color: "#e64a19" }}> *</span>
                              )}
                            </label>
                            <input
                              id="rdSAFollowupDate"
                              type="date"
                              name="followupDate"
                              value={saForm.followupDate}
                              onChange={handleSAChange}
                              required={saForm.callStatus === "Follow-up"}
                            />
                          </div>

                          <div className="rd-k44-field">
                            <label htmlFor="rdSABookingDate">
                              Booking Date
                            </label>

                            <input
                              id="rdSABookingDate"
                              type="date"
                              name="bookingDate"
                              value={saForm.bookingDate}
                              onChange={handleSAChange}
                            />
                          </div>
                          <div className="rd-k44-field">
                            <label htmlFor="rdSAPhone">Phone Number</label>
                            <input
                              id="rdSAPhone"
                              type="text"
                              name="phoneNumber"
                              inputMode="numeric"
                              maxLength={10}
                              placeholder="10-digit phone number"
                              value={saForm.phoneNumber}
                              onChange={handleSAChange}
                            />
                          </div>
                          <div className="rd-k44-field">
                            <label htmlFor="rdSAPincode">Pincode</label>
                            <input
                              id="rdSAPincode"
                              type="text"
                              name="pincode"
                              inputMode="numeric"
                              maxLength={6}
                              placeholder="6-digit pincode"
                              value={saForm.pincode}
                              onChange={handleSAChange}
                            />
                          </div>
                          <div className="rd-k44-field">
                            <label htmlFor="rdSAPresentDistrict">
                              Present District
                            </label>

                            <select
                              id="rdSAPresentDistrict"
                              name="presentDistrict"
                              value={saForm.presentDistrict}
                              onChange={handleSAChange}
                            >
                              <option value="">Select Present District</option>

                              {KERALA_DISTRICTS.map((district) => (
                                <option key={district} value={district}>
                                  {district}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="rd-k44-field">
                            <label htmlFor="rdSACallStatus">
                              SA Call Status
                            </label>
                            <select
                              id="rdSACallStatus"
                              name="callStatus"
                              value={saForm.callStatus}
                              onChange={handleSAChange}
                              required
                            >
                              <option value="">Select SA Call Status</option>
                              <option value="Closed">Closed</option>
                              <option value="Complaint">Complaint</option>
                              <option value="Follow-up">Follow-up</option>
                            </select>
                          </div>
                          <div className="rd-k44-field rd-k44-voice-field">
                            <label htmlFor="rdSARemarks">SA Remarks</label>
                            <textarea
                              id="rdSARemarks"
                              name="saRemarks"
                              rows={2}
                              placeholder="Enter Service Advisor call remarks..."
                              value={saForm.saRemarks}
                              onChange={handleSAChange}
                            />
                          </div>
                        </div>
                        {saError && (
                          <div className="rd-k44-call-alert error">
                            <FiAlertCircle />
                            <span>{saError}</span>
                          </div>
                        )}
                        {saSuccess && (
                          <div className="rd-k44-call-alert success">
                            <FiCheckCircle />
                            <span>{saSuccess}</span>
                          </div>
                        )}
                        <div className="rd-k44-call-actions">
                          <span>
                            {saCall?.updated_by_name
                              ? `Last updated by ${saCall.updated_by_name}`
                              : "No previous SA Call update"}
                          </span>
                          <button type="submit" disabled={savingSA}>
                            {savingSA ? (
                              <FiRefreshCw className="rd-k44-spin" />
                            ) : (
                              <FiSave />
                            )}
                            {savingSA ? "Saving..." : "Save SA Call"}
                          </button>
                        </div>
                      </form>
                    ) : activeCallSection === "service" ? (
                      <form
                        className="rd-k44-call-form"
                        onSubmit={handleSaveCall}
                      >
                        <div className="rd-k44-call-grid">
                          <div className="rd-k44-field">
                            <label htmlFor="rdContactDate">Contact Date</label>

                            <input
                              id="rdContactDate"
                              type="date"
                              name="contactDate"
                              value={callForm.contactDate}
                              onChange={handleCallChange}
                              required
                            />
                          </div>

                          <div className="rd-k44-field">
                            <label htmlFor="rdCaseStatus">Case Status</label>

                            <select
                              id="rdCaseStatus"
                              name="statusId"
                              value={callForm.statusId}
                              onChange={handleStatusChange}
                              required
                            >
                              <option value="">Select status</option>

                              {statuses.map((status) => (
                                <option key={status.id} value={status.id}>
                                  {status.status_name}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="rd-k44-field">
                            <label htmlFor="rdCaseSubstatus">
                              Case Substatus
                            </label>

                            <select
                              id="rdCaseSubstatus"
                              name="substatusId"
                              value={callForm.substatusId}
                              onChange={handleCallChange}
                              disabled={!callForm.statusId}
                              required
                            >
                              <option value="">
                                {callForm.statusId
                                  ? "Select substatus"
                                  : "Select status first"}
                              </option>

                              {substatuses.map((substatus) => (
                                <option key={substatus.id} value={substatus.id}>
                                  {substatus.substatus_name}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="rd-k44-field">
                            <label htmlFor="rdFollowupDate">
                              Follow-up Date
                              {callForm.callStatus === "Follow-up" && (
                                <span style={{ color: "#e64a19" }}> *</span>
                              )}
                            </label>

                            <input
                              id="rdFollowupDate"
                              type="date"
                              name="followupDate"
                              value={callForm.followupDate}
                              onChange={handleCallChange}
                              required={callForm.callStatus === "Follow-up"}
                            />
                          </div>

                          {showBookingDate && (
                            <div className="rd-k44-field">
                              <label htmlFor="rdBookingDate">
                                Booking Date
                              </label>

                              <input
                                id="rdBookingDate"
                                type="date"
                                name="bookingDate"
                                value={callForm.bookingDate}
                                onChange={handleCallChange}
                                required
                              />
                            </div>
                          )}

                          <div className="rd-k44-field">
                            <label htmlFor="rdServiceShieldEndDate">
                              Shield End Date
                            </label>

                            <input
                              id="rdServiceShieldEndDate"
                              type="date"
                              name="shieldEndDate"
                              value={callForm.shieldEndDate}
                              onChange={handleCallChange}
                            />
                          </div>

                          <div className="rd-k44-field">
                            <label htmlFor="rdCallPhone">Phone Number</label>

                            <input
                              id="rdCallPhone"
                              type="text"
                              name="phoneNumber"
                              inputMode="numeric"
                              maxLength={10}
                              placeholder="10-digit phone number"
                              value={callForm.phoneNumber}
                              onChange={handleCallChange}
                              required
                            />
                          </div>

                          <div className="rd-k44-field">
                            <label htmlFor="rdCallPincode">Pincode</label>

                            <input
                              id="rdCallPincode"
                              type="text"
                              name="pincode"
                              inputMode="numeric"
                              maxLength={6}
                              placeholder="6-digit pincode"
                              value={callForm.pincode}
                              onChange={handleCallChange}
                              required
                            />
                          </div>

                          <div className="rd-k44-field">
                            <label htmlFor="rdCallOutcome">Status</label>

                            <select
                              id="rdCallOutcome"
                              name="callStatus"
                              value={callForm.callStatus}
                              onChange={handleCallChange}
                              required
                            >
                              <option value="">Select status</option>
                              <option value="Closed">Closed</option>
                              <option value="Complaint">Complaint</option>
                              <option value="Follow-up">Follow-up</option>
                            </select>
                          </div>

                          <div className="rd-k44-field rd-k44-voice-field">
                            <label htmlFor="rdCustomerVoice">
                              Customer Voice
                            </label>

                            <textarea
                              id="rdCustomerVoice"
                              name="customerVoice"
                              rows={2}
                              placeholder="Enter customer feedback or call remarks..."
                              value={callForm.customerVoice}
                              onChange={handleCallChange}
                            />
                          </div>
                        </div>

                        {callError && (
                          <div className="rd-k44-call-alert error">
                            <FiAlertCircle />
                            <span>{callError}</span>
                          </div>
                        )}

                        {callSuccess && (
                          <div className="rd-k44-call-alert success">
                            <FiCheckCircle />
                            <span>{callSuccess}</span>
                          </div>
                        )}

                        <div className="rd-k44-call-actions">
                          <span>
                            {callCase?.updated_by_name
                              ? `Last updated by ${callCase.updated_by_name}`
                              : "No previous call update"}
                          </span>

                          <button type="submit" disabled={savingCall}>
                            {savingCall ? (
                              <FiRefreshCw className="rd-k44-spin" />
                            ) : (
                              <FiSave />
                            )}

                            {savingCall ? "Saving..." : "Save Call Details"}
                          </button>
                        </div>
                      </form>
                    ) : (
                      <form
                        className="rd-k44-call-form"
                        onSubmit={handleSaveWelcome}
                      >
                        {/* READ-ONLY DELIVERY FEEDBACK */}
                        <div className="rd-k44-feedback-panel">
                          <div className="rd-k44-feedback-heading">
                            <div>
                              <h4>Delivery Feedback</h4>
                              <span>Information received from Sales Data</span>
                            </div>

                            <span className="rd-k44-feedback-count">
                              {welcomeFeedbackFields.length} FIELDS
                            </span>
                          </div>

                          <div className="rd-k44-feedback-grid">
                            {welcomeFeedbackFields.map((field) => (
                              <div
                                className={`rd-k44-feedback-item ${
                                  field.key === "d1Remarks"
                                    ? "remarks-item"
                                    : ""
                                }`}
                                key={field.key}
                              >
                                <span>{field.label}</span>
                                <strong title={getFeedbackValue(field)}>
                                  {getFeedbackValue(field)}
                                </strong>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="rd-k44-call-grid">
                          <div className="rd-k44-field">
                            <label htmlFor="rdWelcomeContactDate">
                              Contact Date
                            </label>
                            <input
                              id="rdWelcomeContactDate"
                              type="date"
                              name="contactDate"
                              value={welcomeForm.contactDate}
                              onChange={handleWelcomeChange}
                              required
                            />
                          </div>

                          <div className="rd-k44-field">
                            <label htmlFor="rdWelcomeStatus">
                              Welcome Status
                            </label>
                            <select
                              id="rdWelcomeStatus"
                              name="statusId"
                              value={welcomeForm.statusId}
                              onChange={handleWelcomeStatusChange}
                              required
                            >
                              <option value="">Select status</option>
                              {welcomeStatuses.map((status) => (
                                <option key={status.id} value={status.id}>
                                  {status.status_name}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="rd-k44-field">
                            <label htmlFor="rdWelcomeSubstatus">
                              Welcome Substatus
                            </label>
                            <select
                              id="rdWelcomeSubstatus"
                              name="substatusId"
                              value={welcomeForm.substatusId}
                              onChange={handleWelcomeChange}
                              disabled={!welcomeForm.statusId}
                            >
                              <option value="">
                                {welcomeForm.statusId
                                  ? "Select substatus"
                                  : "Select status first"}
                              </option>
                              {welcomeSubstatuses.map((substatus) => (
                                <option key={substatus.id} value={substatus.id}>
                                  {substatus.substatus_name}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="rd-k44-field">
                            <label htmlFor="rdWelcomeFollowupDate">
                              Follow-up Date
                              {welcomeForm.callStatus === "Follow-up" && (
                                <span style={{ color: "#e64a19" }}> *</span>
                              )}
                            </label>
                            <input
                              id="rdWelcomeFollowupDate"
                              type="date"
                              name="followupDate"
                              value={welcomeForm.followupDate}
                              onChange={handleWelcomeChange}
                              required={welcomeForm.callStatus === "Follow-up"}
                            />
                          </div>

                          <div className="rd-k44-field">
                            <label htmlFor="rdWelcomeShieldEndDate">
                              Shield End Date
                            </label>

                            <input
                              id="rdWelcomeShieldEndDate"
                              type="date"
                              name="shieldEndDate"
                              value={welcomeForm.shieldEndDate}
                              onChange={handleWelcomeChange}
                            />
                          </div>

                          <div className="rd-k44-field">
                            <label htmlFor="rdWelcomeRsaEndDate">
                              RSA End Date
                            </label>

                            <input
                              id="rdWelcomeRsaEndDate"
                              type="date"
                              name="rsaEndDate"
                              value={welcomeForm.rsaEndDate}
                              onChange={handleWelcomeChange}
                            />
                          </div>

                          <div className="rd-k44-field">
                            <label htmlFor="rdWelcomePhone">Phone Number</label>
                            <input
                              id="rdWelcomePhone"
                              type="text"
                              name="phoneNumber"
                              inputMode="numeric"
                              maxLength={10}
                              placeholder="10-digit phone number"
                              value={welcomeForm.phoneNumber}
                              onChange={handleWelcomeChange}
                              required
                            />
                          </div>

                          <div className="rd-k44-field">
                            <label htmlFor="rdWelcomePincode">Pincode</label>
                            <input
                              id="rdWelcomePincode"
                              type="text"
                              name="pincode"
                              inputMode="numeric"
                              maxLength={6}
                              placeholder="6-digit pincode"
                              value={welcomeForm.pincode}
                              onChange={handleWelcomeChange}
                              required
                            />
                          </div>

                          <div className="rd-k44-field">
                            <label htmlFor="rdWelcomePresentDistrict">
                              Present District
                            </label>

                            <select
                              id="rdWelcomePresentDistrict"
                              name="presentDistrict"
                              value={welcomeForm.presentDistrict}
                              onChange={handleWelcomeChange}
                            >
                              <option value="">Select district</option>

                              {KERALA_DISTRICTS.map((district) => (
                                <option key={district} value={district}>
                                  {district}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="rd-k44-field">
                            <label htmlFor="rdWelcomeCallStatus">
                              Call Status
                            </label>
                            <select
                              id="rdWelcomeCallStatus"
                              name="callStatus"
                              value={welcomeForm.callStatus}
                              onChange={handleWelcomeChange}
                              required
                            >
                              <option value="">Select Call Status</option>
                              <option value="Due">Due</option>
                              <option value="Feedback">Feedback</option>
                              <option value="Concern">Concern</option>
                              <option value="Follow-up">Follow-up</option>
                              <option value="Satisfied">Satisfied</option>
                            </select>
                          </div>

                          <div className="rd-k44-field rd-k44-voice-field">
                            <label htmlFor="rdWelcomeCustomerVoice">
                              Customer Voice
                            </label>
                            <textarea
                              id="rdWelcomeCustomerVoice"
                              name="customerVoice"
                              rows={2}
                              placeholder="Enter customer feedback or call remarks..."
                              value={welcomeForm.customerVoice}
                              onChange={handleWelcomeChange}
                            />
                          </div>
                        </div>

                        {welcomeError && (
                          <div className="rd-k44-call-alert error">
                            <FiAlertCircle />
                            <span>{welcomeError}</span>
                          </div>
                        )}

                        {welcomeSuccess && (
                          <div className="rd-k44-call-alert success">
                            <FiCheckCircle />
                            <span>{welcomeSuccess}</span>
                          </div>
                        )}

                        <div className="rd-k44-call-actions">
                          <span>
                            {welcomeCall?.updated_by_name
                              ? `Last updated by ${welcomeCall.updated_by_name}`
                              : "No previous Welcome Call update"}
                          </span>
                          <button type="submit" disabled={savingWelcome}>
                            {savingWelcome ? (
                              <FiRefreshCw className="rd-k44-spin" />
                            ) : (
                              <FiSave />
                            )}
                            {savingWelcome ? "Saving..." : "Save Welcome Call"}
                          </button>
                        </div>
                      </form>
                    )}
                  </section>

                  {/* CALL HISTORY */}

                  <section className="rd-k44-section rd-k44-call-history-section">
                    <div className="rd-k44-section-heading">
                      <div>
                        <h3>
                          <FiClock />
                          Call History
                        </h3>
                        <p>Previous updates and customer interactions</p>
                      </div>

                      <span className="rd-k44-service-count">
                        {history.length} UPDATES
                      </span>
                    </div>

                    {history.length > 0 ? (
                      <div className="rd-k44-history-table-wrapper">
                        <table className="rd-k44-history-table">
                          <thead>
                            <tr>
                              <th>#</th>
                              <th>Call Type</th>
                              <th>Updated By</th>
                              <th>Date & Time</th>
                              <th>Case Status</th>
                              <th>Substatus</th>
                              <th>Contact Date</th>
                              <th>Follow-up Date</th>
                              <th>Booking Date</th>
                              <th>Shield End Date</th>
                              <th>RSA End Date</th>
                              <th>Phone Number</th>
                              <th>Pincode</th>
                              <th>Present District</th>
                              <th>D+1 Remarks</th>
                              <th>SA Remarks</th>
                              <th>Customer Voice</th>
                              <th>Call Status</th>
                            </tr>
                          </thead>

                          <tbody>
                            {history.map((item, index) => (
                              <tr key={item.id}>
                                <td className="rd-k44-row-number">
                                  {index + 1}
                                </td>

                                <td>
                                  <span
                                    className={`rd-k44-call-type ${item.call_type === "WELCOME" ? "welcome" : item.call_type === "SA" ? "sa" : "service"}`}
                                  >
                                    {item.call_type === "WELCOME"
                                      ? "Welcome Call"
                                      : item.call_type === "SA"
                                        ? "SA Call"
                                        : "Service Call"}
                                  </span>
                                </td>

                                <td className="rd-k44-history-user">
                                  {item.updated_by_name || "Unknown"}
                                </td>

                                <td>{formatDateTime(item.updated_at)}</td>

                                <td>
                                  <HistoryChange
                                    oldValue={item.old_status}
                                    newValue={item.new_status}
                                  />
                                </td>

                                <td>
                                  <HistoryChange
                                    oldValue={item.old_substatus}
                                    newValue={item.new_substatus}
                                  />
                                </td>

                                <td>{formatDate(item.new_contact_date)}</td>

                                <td>{formatDate(item.new_followup_date)}</td>

                                <td>
                                  <HistoryChange
                                    oldValue={item.old_booking_date}
                                    newValue={item.new_booking_date}
                                  />
                                </td>

                                <td>
                                  <HistoryChange
                                    oldValue={item.old_shield_end_date}
                                    newValue={item.new_shield_end_date}
                                  />
                                </td>

                                <td>
                                  <HistoryChange
                                    oldValue={item.old_rsa_end_date}
                                    newValue={item.new_rsa_end_date}
                                  />
                                </td>

                                <td>
                                  <HistoryChange
                                    oldValue={item.old_phone_number}
                                    newValue={item.new_phone_number}
                                  />
                                </td>

                                <td>
                                  <HistoryChange
                                    oldValue={item.old_pincode}
                                    newValue={item.new_pincode}
                                  />
                                </td>

                                <td>
                                  <HistoryChange
                                    oldValue={item.old_present_district}
                                    newValue={item.new_present_district}
                                  />
                                </td>

                                <td className="rd-k44-history-voice">
                                  <HistoryChange
                                    oldValue={item.old_d1_remarks}
                                    newValue={item.new_d1_remarks}
                                  />
                                </td>

                                <td className="rd-k44-history-voice">
                                  <HistoryChange
                                    oldValue={item.old_sa_remarks}
                                    newValue={item.new_sa_remarks}
                                  />
                                </td>

                                <td className="rd-k44-history-voice">
                                  {item.new_customer_voice || "—"}
                                </td>

                                <td>
                                  <HistoryChange
                                    oldValue={item.old_call_status}
                                    newValue={item.new_call_status}
                                  />
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div className="rd-k44-empty">
                        No call history available for this chassis yet.
                      </div>
                    )}
                  </section>
                </>
              )}

              {/* SERVICE HISTORY */}

              <section className="rd-k44-section rd-k44-service-section">
                <button
                  type="button"
                  className="rd-k44-service-toggle"
                  onClick={() => setServiceExpanded((prev) => !prev)}
                  aria-expanded={serviceExpanded}
                >
                  <div className="rd-k44-service-toggle-title">
                    <div className="rd-k44-service-toggle-icon">
                      <FiFileText />
                    </div>

                    <div>
                      <h3>Service History</h3>
                      <p>Complete repair order information</p>
                    </div>
                  </div>

                  <div className="rd-k44-service-toggle-right">
                    <span className="rd-k44-service-count">
                      {record.serviceCount ?? services.length} RECORDS
                    </span>

                    {serviceExpanded ? <FiChevronUp /> : <FiChevronDown />}
                  </div>
                </button>

                {serviceExpanded && (
                  <div className="rd-k44-service-content">
                    {services.length > 0 ? (
                      <div className="rd-k44-service-table-wrapper">
                        <table className="rd-k44-service-table">
                          <thead>
                            <tr>
                              <th>#</th>
                              <th>RO Number</th>
                              <th>Bill Date</th>
                              <th>Registration</th>
                              <th>Dealer Location</th>
                              <th>Category</th>
                              <th>Service Type</th>
                              <th>Service Advisor</th>
                              <th>Product</th>
                              <th>Segment</th>
                            </tr>
                          </thead>

                          <tbody>
                            {services.map((service, index) => (
                              <tr key={service.sourceServiceId || index}>
                                <td className="rd-k44-row-number">
                                  {index + 1}
                                </td>

                                <td className="rd-k44-ro-number">
                                  {service.repairOrderNumber || "—"}
                                </td>

                                <td>{formatDate(service.billDate)}</td>

                                <td>{service.registrationNumber || "—"}</td>

                                <td>{service.dealerLocation || "—"}</td>

                                <td>
                                  <span className="rd-k44-category">
                                    {service.serviceCategory || "—"}
                                  </span>
                                </td>

                                <td>{service.serviceType || "—"}</td>

                                <td>{service.roServiceAdvisor || "—"}</td>

                                <td>{service.productName || "—"}</td>

                                <td>
                                  <span className="rd-k44-segment">
                                    {service.segment || "—"}
                                  </span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div className="rd-k44-empty">
                        No service history available for this chassis.
                      </div>
                    )}
                  </div>
                )}
              </section>
            </div>
          ) : null}
        </main>

        {/* FOOTER */}

        <footer className="rd-k44-footer">
          <span>
            {record
              ? `${record.serviceCount ?? services.length} service records`
              : "Chassis Master"}
          </span>

          <button type="button" onClick={onClose}>
            <FiX />
            Close
          </button>
        </footer>
      </div>
    </div>
  );
}

export default ChassisDetailsModal;
