import { useCallback, useEffect, useRef, useState } from "react";
import {
  FiCalendar,
  FiAlertCircle,
  FiCheckCircle,
  FiRefreshCw,
  FiSearch,
  FiPhone,
  FiChevronLeft,
  FiChevronRight,
  FiUsers,
  FiX,
  FiFolder,
} from "react-icons/fi";

import ChassisDetailsModal from "../components/ChassisDetailsModal";
import api from "../services/api";
import "./FollowupDashboard.css";

const PAGE_LIMIT = 25;

const OPEN_FILTERS = [
  { label: "All Open", value: "" },
  { label: "Follow-up", value: "Follow-up" },
  { label: "Complaint", value: "Complaint" },
];

function FollowupDashboard() {
  const currentUser = JSON.parse(
    sessionStorage.getItem("retention_user") || "{}",
  );

  const isAdmin = currentUser.role === "admin";
  const isManager = currentUser.role === "manager";
  const canFilterTelecallers = isAdmin || isManager;

  const [summary, setSummary] = useState({
    total: 0,
    open: 0,
    closed: 0,
    complaints: 0,
    followups: 0,
  });

  const [mainTab, setMainTab] = useState("service");

  const [welcomeView, setWelcomeView] = useState("due");
  const [welcomeStatusFilter, setWelcomeStatusFilter] = useState("");

  const [welcomeSummary, setWelcomeSummary] = useState({
    total: 0,
    due: 0,
    completed: 0,
  });
  const [welcomeFollowups, setWelcomeFollowups] = useState([]);
  const [welcomePage, setWelcomePage] = useState(1);
  const [welcomePagination, setWelcomePagination] = useState({
    page: 1,
    limit: PAGE_LIMIT,
    total: 0,
    totalPages: 0,
  });
  const [welcomeLoading, setWelcomeLoading] = useState(false);
  const [welcomeSearch, setWelcomeSearch] = useState("");

  const [saView, setSAView] = useState("due");
  const [saStatusFilter, setSAStatusFilter] = useState("");

  const [saSummary, setSASummary] = useState({
    total: 0,
    due: 0,
    completed: 0,
    complaints: 0,
    followups: 0,
  });

  const [saFollowups, setSAFollowups] = useState([]);
  const [saPage, setSAPage] = useState(1);

  const [saPagination, setSAPagination] = useState({
    page: 1,
    limit: PAGE_LIMIT,
    total: 0,
    totalPages: 0,
  });

  const [saLoading, setSALoading] = useState(false);
  const [saSearch, setSASearch] = useState("");

  const [saFollowupDateFilter, setSAFollowupDateFilter] = useState("");

  const [saContactDateFilter, setSAContactDateFilter] = useState("");

  const [followups, setFollowups] = useState([]);
  const [users, setUsers] = useState([]);

  const [view, setView] = useState("open");
  const [statusFilter, setStatusFilter] = useState("");
  const [updatedBy, setUpdatedBy] = useState("");
  const [search, setSearch] = useState("");

  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: PAGE_LIMIT,
    total: 0,
    totalPages: 0,
  });

  const [loading, setLoading] = useState(true);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [selectedChassis, setSelectedChassis] = useState(null);

  const [caseStatuses, setCaseStatuses] = useState([]);
  const [caseSubstatuses, setCaseSubstatuses] = useState([]);

  const [caseStatusId, setCaseStatusId] = useState("");
  const [caseSubstatusId, setCaseSubstatusId] = useState("");

  const [followupDateFilter, setFollowupDateFilter] = useState("");
  const [contactDateFilter, setContactDateFilter] = useState("");

  const [welcomeFollowupDateFilter, setWelcomeFollowupDateFilter] =
    useState("");
  const [welcomeContactDateFilter, setWelcomeContactDateFilter] = useState("");

  const [bookingDateFilter, setBookingDateFilter] = useState("");
  const [saBookingDateFilter, setSABookingDateFilter] = useState("");

  const substatusCache = useRef({});

  // LOAD SUMMARY
  const loadSummary = useCallback(async () => {
    const params = {};

    if (canFilterTelecallers && updatedBy) {
      params.updatedBy = updatedBy;
    }

    const response = await api.get("/call-section/followups/summary", {
      params,
    });

    setSummary(
      response.data.summary || {
        total: 0,
        open: 0,
        closed: 0,
        complaints: 0,
        followups: 0,
      },
    );
  }, [canFilterTelecallers, updatedBy]);

  // LOAD RECORDS
  const loadFollowups = useCallback(async () => {
    const params = {
      page,
      limit: PAGE_LIMIT,
      view,
    };

    if (followupDateFilter) {
      params.followupDate = followupDateFilter;
    }

    if (view === "open" && statusFilter) {
      params.status = statusFilter;
    }

    if (canFilterTelecallers && updatedBy) {
      params.updatedBy = updatedBy;
    }

    if (caseStatusId) {
      params.caseStatusId = caseStatusId;
    }

    if (caseSubstatusId) {
      params.caseSubstatusId = caseSubstatusId;
    }

    if (contactDateFilter) {
      params.contactDate = contactDateFilter;
    }

    if (bookingDateFilter) {
      params.bookingDate = bookingDateFilter;
    }

    const response = await api.get("/call-section/followups", { params });

    setFollowups(response.data.followups || []);

    setPagination(
      response.data.pagination || {
        page: 1,
        limit: PAGE_LIMIT,
        total: 0,
        totalPages: 0,
      },
    );
  }, [
    page,
    view,
    statusFilter,
    canFilterTelecallers,
    updatedBy,
    caseStatusId,
    caseSubstatusId,
    followupDateFilter,
    contactDateFilter,
    bookingDateFilter,
  ]);
  // LOAD ACTIVE USERS FOR ADMIN
  const loadUsers = useCallback(async () => {
    if (!canFilterTelecallers) return;

    try {
      const response = isAdmin
        ? await api.get("/users")
        : await api.get("/call-section/followups/telecallers");

      const activeUsers = (response.data.users || []).filter((user) => {
        const active = Number(user.is_active ?? user.isActive ?? 1);
        return active === 1 && (!user.role || user.role === "user");
      });

      setUsers(activeUsers);
    } catch (err) {
      console.error("Load users error:", err);
      setUsers([]);
    }
  }, [canFilterTelecallers, isAdmin]);

  const loadWelcomeSummary = useCallback(async () => {
    const params = {};

    if (canFilterTelecallers && updatedBy) {
      params.updatedBy = updatedBy;
    }

    const response = await api.get("/call-section/welcome/followups/summary", {
      params,
    });

    setWelcomeSummary(
      response.data.summary || {
        total: 0,
        due: 0,
        completed: 0,
      },
    );
  }, [canFilterTelecallers, updatedBy]);

  const loadSASummary = useCallback(async () => {
    const params = {};

    if (canFilterTelecallers && updatedBy) {
      params.updatedBy = updatedBy;
    }

    const response = await api.get("/call-section/sa/followups/summary", {
      params,
    });

    setSASummary(
      response.data.summary || {
        total: 0,
        due: 0,
        completed: 0,
        complaints: 0,
        followups: 0,
      },
    );
  }, [canFilterTelecallers, updatedBy]);

  const loadSAFollowups = useCallback(async () => {
    setSALoading(true);

    try {
      const params = {
        page: saPage,
        limit: PAGE_LIMIT,
        view: saView,
      };

      if (saView === "due" && saStatusFilter) {
        params.status = saStatusFilter;
      }

      if (canFilterTelecallers && updatedBy) {
        params.updatedBy = updatedBy;
      }

      if (saFollowupDateFilter) {
        params.followupDate = saFollowupDateFilter;
      }

      if (saContactDateFilter) {
        params.contactDate = saContactDateFilter;
      }

      if (saBookingDateFilter) {
        params.bookingDate = saBookingDateFilter;
      }

      const response = await api.get("/call-section/sa/followups", { params });

      setSAFollowups(response.data.followups || []);

      setSAPagination(
        response.data.pagination || {
          page: 1,
          limit: PAGE_LIMIT,
          total: 0,
          totalPages: 0,
        },
      );
    } catch (err) {
      setError(
        err.response?.data?.message || "Unable to load SA Call follow-ups.",
      );
    } finally {
      setSALoading(false);
    }
  }, [
    saPage,
    saView,
    saStatusFilter,
    canFilterTelecallers,
    updatedBy,
    saFollowupDateFilter,
    saContactDateFilter,
    saBookingDateFilter,
  ]);

  const loadWelcomeFollowups = useCallback(async () => {
    setWelcomeLoading(true);

    try {
      const params = {
        page: welcomePage,
        limit: PAGE_LIMIT,
        view: welcomeView,
      };

      if (welcomeView === "due" && welcomeStatusFilter) {
        params.status = welcomeStatusFilter;
      }

      if (canFilterTelecallers && updatedBy) {
        params.updatedBy = updatedBy;
      }

      if (welcomeFollowupDateFilter) {
        params.followupDate = welcomeFollowupDateFilter;
      }

      if (welcomeContactDateFilter) {
        params.contactDate = welcomeContactDateFilter;
      }

      const response = await api.get("/call-section/welcome/followups", {
        params,
      });

      setWelcomeFollowups(response.data.followups || []);

      setWelcomePagination(
        response.data.pagination || {
          page: 1,
          limit: PAGE_LIMIT,
          total: 0,
          totalPages: 0,
        },
      );
    } catch (err) {
      setError(
        err.response?.data?.message ||
          "Unable to load Welcome Call follow-ups.",
      );
    } finally {
      setWelcomeLoading(false);
    }
  }, [
    welcomePage,
    welcomeView,
    welcomeStatusFilter,
    canFilterTelecallers,
    updatedBy,
    welcomeFollowupDateFilter,
    welcomeContactDateFilter,
  ]);

  const loadSADashboard = useCallback(async () => {
    setError("");

    try {
      await Promise.all([loadSASummary(), loadSAFollowups(), loadUsers()]);
    } catch (err) {
      setError(
        err.response?.data?.message || "Unable to load SA Call dashboard.",
      );
    }
  }, [loadSASummary, loadSAFollowups, loadUsers]);

  useEffect(() => {
    if (mainTab === "sa") {
      loadSADashboard();
    }
  }, [mainTab, loadSADashboard]);

  const handleSAViewChange = (nextView) => {
    setSAView(nextView);
    setSAStatusFilter("");
    setSAPage(1);
    setSASearch("");
  };

  const handleSAStatusChange = (nextStatus) => {
    setSAStatusFilter(nextStatus);
    setSAPage(1);
    setSASearch("");
  };

  const filteredSAFollowups = saFollowups.filter((item) => {
    const term = saSearch.toLowerCase().trim();

    if (!term) return true;

    return (
      item.chassis_number?.toLowerCase().includes(term) ||
      item.phone_number?.toLowerCase().includes(term) ||
      item.status_name?.toLowerCase().includes(term) ||
      item.substatus_name?.toLowerCase().includes(term) ||
      item.call_status?.toLowerCase().includes(term) ||
      item.updated_by_name?.toLowerCase().includes(term) ||
      item.sa_remarks?.toLowerCase().includes(term)
    );
  });

  const loadWelcomeDashboard = useCallback(async () => {
    setError("");

    try {
      await Promise.all([
        loadWelcomeSummary(),
        loadWelcomeFollowups(),
        loadUsers(),
      ]);
    } catch (err) {
      setError(
        err.response?.data?.message || "Unable to load Welcome Call dashboard.",
      );
    }
  }, [loadWelcomeSummary, loadWelcomeFollowups, loadUsers]);

  useEffect(() => {
    if (mainTab === "welcome") {
      loadWelcomeDashboard();
    }
  }, [mainTab, loadWelcomeDashboard]);

  // LOAD ACTIVE CASE STATUSES
  const loadCaseStatuses = useCallback(async () => {
    try {
      const response = await api.get("/call-section/statuses");
      setCaseStatuses(response.data.statuses || []);
    } catch (err) {
      console.error("Unable to load case statuses:", err);
    }
  }, []);

  // LOAD SUBSTATUSES FOR SELECTED STATUS
  const loadCaseSubstatuses = useCallback(async (statusId) => {
    if (!statusId) {
      setCaseSubstatuses([]);
      return;
    }

    // Use cached substatuses when available
    if (substatusCache.current[statusId]) {
      setCaseSubstatuses(substatusCache.current[statusId]);
      return;
    }

    try {
      const response = await api.get(
        `/call-section/statuses/${statusId}/substatuses`,
      );

      const rows = response.data.substatuses || [];

      substatusCache.current[statusId] = rows;
      setCaseSubstatuses(rows);
    } catch (err) {
      console.error("Unable to load substatuses:", err);
      setCaseSubstatuses([]);
    }
  }, []);

  useEffect(() => {
    loadCaseStatuses();
  }, [loadCaseStatuses]);

  useEffect(() => {
    loadCaseSubstatuses(caseStatusId);
  }, [caseStatusId, loadCaseSubstatuses]);

  // LOAD DASHBOARD
  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      await Promise.all([loadSummary(), loadFollowups(), loadUsers()]);
    } catch (err) {
      setError(
        err.response?.data?.message || "Unable to load follow-up dashboard.",
      );
    } finally {
      setLoading(false);
    }
  }, [loadSummary, loadFollowups, loadUsers]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleCaseStatusChange = (value) => {
    setCaseStatusId(value);
    setCaseSubstatusId("");
    setPage(1);
  };

  const handleCaseSubstatusChange = (value) => {
    setCaseSubstatusId(value);
    setPage(1);
  };

  // CHANGE MAIN TAB
  const handleViewChange = (nextView) => {
    setView(nextView);
    setStatusFilter("");
    setPage(1);
    setSearch("");
  };

  const handleMainTabChange = (tab) => {
    setMainTab(tab);

    setPage(1);
    setWelcomePage(1);
    setSAPage(1);

    setSearch("");
    setWelcomeSearch("");
    setSASearch("");
  };

  const handleWelcomeViewChange = (nextView) => {
    setWelcomeView(nextView);
    setWelcomeStatusFilter("");
    setWelcomePage(1);
    setWelcomeSearch("");
  };

  const handleWelcomeStatusChange = (nextStatus) => {
    setWelcomeStatusFilter(nextStatus);
    setWelcomePage(1);
    setWelcomeSearch("");
  };

  const filteredWelcomeFollowups = welcomeFollowups.filter((item) => {
    const term = welcomeSearch.toLowerCase().trim();

    if (!term) return true;

    return (
      item.chassis_number?.toLowerCase().includes(term) ||
      item.phone_number?.toLowerCase().includes(term) ||
      item.status_name?.toLowerCase().includes(term) ||
      item.substatus_name?.toLowerCase().includes(term) ||
      item.call_status?.toLowerCase().includes(term) ||
      item.updated_by_name?.toLowerCase().includes(term) ||
      item.customer_voice?.toLowerCase().includes(term)
    );
  });

  // CHANGE OPEN STATUS FILTER
  const handleStatusChange = (nextStatus) => {
    setStatusFilter(nextStatus);
    setPage(1);
    setSearch("");
  };

  // SEARCH CURRENT PAGE
  const filteredFollowups = followups.filter((item) => {
    const term = search.toLowerCase().trim();

    if (!term) return true;

    return (
      item.chassis_number?.toLowerCase().includes(term) ||
      item.phone_number?.toLowerCase().includes(term) ||
      item.status_name?.toLowerCase().includes(term) ||
      item.substatus_name?.toLowerCase().includes(term) ||
      item.call_status?.toLowerCase().includes(term) ||
      item.updated_by_name?.toLowerCase().includes(term) ||
      item.booking_date?.toLowerCase().includes(term) ||
      item.customer_voice?.toLowerCase().includes(term)
    );
  });

  const formatDate = (date) => {
    if (!date) return "—";

    const value = String(date).slice(0, 10);
    const parsed = new Date(`${value}T00:00:00`);

    if (Number.isNaN(parsed.getTime())) return "—";

    return parsed.toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  };

  const getStatusClass = (status) => {
    if (status === "Closed") return "closed";
    if (status === "Complaint") return "complaint";
    if (status === "Follow-up") return "followup";
    return "";
  };

  const getWelcomeStatusClass = (status) => {
    return status === "Satisfied" ? "closed" : "followup";
  };

  const getUserId = (user) => user.id ?? user._id;

  const getUserName = (user) =>
    user.full_name || user.name || user.username || "Unnamed user";

  const getUserDisplayName = (user) => {
    const name = getUserName(user);

    const branch =
      user.branchShort ||
      user.branchId?.branchShort ||
      user.branchName ||
      user.branchId?.branchName ||
      "";

    return branch ? `${name} (${branch})` : name;
  };
  const columnCount = 10;

  return (
    <div className="rd-kit-followups-page">
      {/* TOP HEADER */}
      <div className="rd-fd-header">
        <div className="rd-fd-heading">
          <div className="rd-fd-heading-icon">
            <FiCalendar />
          </div>

          <div>
            <h2>Follow-up Dashboard</h2>
            <p>Customer calls and follow-up management</p>
          </div>
        </div>

        <button
          type="button"
          className="rd-fd-refresh"
          onClick={
            mainTab === "service"
              ? loadDashboard
              : mainTab === "welcome"
                ? loadWelcomeDashboard
                : loadSADashboard
          }
          disabled={loading || welcomeLoading || saLoading}
          title="Refresh dashboard"
        >
          <FiRefreshCw
            className={
              loading || welcomeLoading || saLoading ? "rd-fd-spin" : ""
            }
          />
          <span>Refresh</span>
        </button>
      </div>

      {/* ALERTS */}
      {error && (
        <div className="rd-fd-alert error">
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

      {success && (
        <div className="rd-fd-alert success">
          <FiCheckCircle />
          <span>{success}</span>
          <button
            type="button"
            onClick={() => setSuccess("")}
            aria-label="Close message"
          >
            <FiX />
          </button>
        </div>
      )}

      <div className="rd-fd-main-tabs">
        <button
          type="button"
          className={mainTab === "service" ? "active" : ""}
          onClick={() => handleMainTabChange("service")}
        >
          <FiPhone />
          <span>Service Calls</span>
          <b>{summary.total}</b>
        </button>

        <button
          type="button"
          className={mainTab === "welcome" ? "active" : ""}
          onClick={() => handleMainTabChange("welcome")}
        >
          <FiUsers />
          <span>Welcome Calls</span>
          <b>{welcomeSummary.total}</b>
        </button>
        <button
          type="button"
          className={mainTab === "sa" ? "active" : ""}
          onClick={() => handleMainTabChange("sa")}
        >
          <FiPhone />
          <span>SA Calls</span>
          <b>{saSummary.total}</b>
        </button>
      </div>

      {mainTab === "service" ? (
        <div className="rd-fd-summary">
          <div className="rd-fd-stat total">
            <div className="rd-fd-stat-icon">
              <FiUsers />
            </div>
            <div className="rd-fd-stat-info">
              <span>Total Records</span>
              <strong>{summary.total}</strong>
            </div>
          </div>

          <div className="rd-fd-stat open">
            <div className="rd-fd-stat-icon">
              <FiFolder />
            </div>
            <div className="rd-fd-stat-info">
              <span>Open Calls</span>
              <strong>{summary.open}</strong>
            </div>
          </div>

          <div className="rd-fd-stat complaint">
            <div className="rd-fd-stat-icon">
              <FiAlertCircle />
            </div>
            <div className="rd-fd-stat-info">
              <span>Complaints</span>
              <strong>{summary.complaints}</strong>
            </div>
          </div>

          <div className="rd-fd-stat closed">
            <div className="rd-fd-stat-icon">
              <FiCheckCircle />
            </div>
            <div className="rd-fd-stat-info">
              <span>Closed Calls</span>
              <strong>{summary.closed}</strong>
            </div>
          </div>
        </div>
      ) : mainTab === "welcome" ? (
        <div className="rd-fd-summary rd-fd-welcome-summary">
          <div className="rd-fd-stat total">
            <div className="rd-fd-stat-icon">
              <FiUsers />
            </div>
            <div className="rd-fd-stat-info">
              <span>Total Welcome Calls</span>
              <strong>{welcomeSummary.total}</strong>
            </div>
          </div>

          <div className="rd-fd-stat open">
            <div className="rd-fd-stat-icon">
              <FiFolder />
            </div>
            <div className="rd-fd-stat-info">
              <span>Open / Due</span>
              <strong>{welcomeSummary.due}</strong>
            </div>
          </div>

          <div className="rd-fd-stat closed">
            <div className="rd-fd-stat-icon">
              <FiCheckCircle />
            </div>
            <div className="rd-fd-stat-info">
              <span>Completed</span>
              <strong>{welcomeSummary.completed}</strong>
            </div>
          </div>
        </div>
      ) : (
        <div className="rd-fd-summary rd-fd-welcome-summary">
          <div className="rd-fd-stat total">
            <div className="rd-fd-stat-icon">
              <FiUsers />
            </div>
            <div className="rd-fd-stat-info">
              <span>Total SA Calls</span>
              <strong>{saSummary.total}</strong>
            </div>
          </div>

          <div className="rd-fd-stat open">
            <div className="rd-fd-stat-icon">
              <FiFolder />
            </div>
            <div className="rd-fd-stat-info">
              <span>Open / Due</span>
              <strong>{saSummary.due}</strong>
            </div>
          </div>

          <div className="rd-fd-stat complaint">
            <div className="rd-fd-stat-icon">
              <FiAlertCircle />
            </div>
            <div className="rd-fd-stat-info">
              <span>Complaints</span>
              <strong>{saSummary.complaints}</strong>
            </div>
          </div>

          <div className="rd-fd-stat closed">
            <div className="rd-fd-stat-icon">
              <FiCheckCircle />
            </div>
            <div className="rd-fd-stat-info">
              <span>Closed Calls</span>
              <strong>{saSummary.completed}</strong>
            </div>
          </div>
        </div>
      )}

      {/* MAIN WORKSPACE */}

      {mainTab === "service" ? (
        <div className="rd-fd-workspace">
          {/* VIEW NAVIGATION */}
          <div className="rd-fd-navigation">
            <div className="rd-fd-view-tabs">
              <button
                type="button"
                className={view === "open" ? "active open" : ""}
                onClick={() => handleViewChange("open")}
              >
                <FiFolder />
                <span>Open Calls</span>
                <b>{summary.open}</b>
              </button>

              <button
                type="button"
                className={view === "closed" ? "active closed" : ""}
                onClick={() => handleViewChange("closed")}
              >
                <FiCheckCircle />
                <span>Closed Calls</span>
                <b>{summary.closed}</b>
              </button>
            </div>

            <div className="rd-fd-toolbar">
              {/* STATUS FILTER */}
              <div className="rd-fd-status-filters">
                {view === "open" ? (
                  OPEN_FILTERS.map((item) => (
                    <button
                      type="button"
                      key={item.value || "all"}
                      className={statusFilter === item.value ? "active" : ""}
                      onClick={() => handleStatusChange(item.value)}
                    >
                      {item.label}
                    </button>
                  ))
                ) : (
                  <span className="rd-fd-closed-label">
                    Showing closed customer calls
                  </span>
                )}
              </div>

              {/* RIGHT TOOLBAR */}
              <div className="rd-fd-toolbar-right">
                {canFilterTelecallers && (
                  <select
                    className="rd-fd-user-filter"
                    value={updatedBy}
                    onChange={(e) => {
                      setUpdatedBy(e.target.value);
                      setPage(1);
                      setWelcomePage(1);
                    }}
                    aria-label="Filter by telecaller"
                  >
                    <option value="">
                      {isManager ? "All My Telecallers" : "All Users"}
                    </option>

                    {users.map((user) => (
                      <option key={getUserId(user)} value={getUserId(user)}>
                        {getUserDisplayName(user)}
                      </option>
                    ))}
                  </select>
                )}

                <div className="rd-fd-search">
                  <FiSearch />
                  <input
                    type="text"
                    placeholder="Search records..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />

                  {search && (
                    <button
                      type="button"
                      onClick={() => setSearch("")}
                      title="Clear search"
                    >
                      <FiX />
                    </button>
                  )}
                </div>

                <div className="rd-fd-record-count">
                  <strong>{filteredFollowups.length}</strong>
                  <span>/ {pagination.total}</span>
                </div>
              </div>
            </div>
          </div>

          {/* DATA TABLE */}
          <div className="rd-fd-table-container">
            <table className="rd-fd-table">
              <thead>
                <tr>
                  <th className="number-col">#</th>
                  <th>Chassis Number</th>
                  <th className="rd-fd-followup-date-header">
                    <div className="rd-fd-date-header-filter">
                      <span>Contact Date</span>
                      <input
                        type="date"
                        value={contactDateFilter}
                        onChange={(e) => {
                          setContactDateFilter(e.target.value);
                          setPage(1);
                        }}
                        title="Filter by contact date"
                        aria-label="Filter by contact date"
                      />
                      {contactDateFilter && (
                        <button
                          type="button"
                          onClick={() => {
                            setContactDateFilter("");
                            setPage(1);
                          }}
                          title="Clear contact date filter"
                          aria-label="Clear contact date filter"
                        >
                          <FiX />
                        </button>
                      )}
                    </div>
                  </th>
                  <th className="rd-fd-followup-date-header">
                    <div className="rd-fd-date-header-filter">
                      <span>Follow-up Date</span>

                      <input
                        type="date"
                        value={followupDateFilter}
                        onChange={(e) => {
                          setFollowupDateFilter(e.target.value);
                          setPage(1);
                        }}
                        title="Filter by follow-up date"
                        aria-label="Filter by follow-up date"
                      />

                      {followupDateFilter && (
                        <button
                          type="button"
                          onClick={() => {
                            setFollowupDateFilter("");
                            setPage(1);
                          }}
                          title="Clear date filter"
                          aria-label="Clear follow-up date filter"
                        >
                          <FiX />
                        </button>
                      )}
                    </div>
                  </th>
                  <th className="rd-fd-followup-date-header">
                    <div className="rd-fd-date-header-filter">
                      <span>Booking Date</span>

                      <input
                        type="date"
                        value={bookingDateFilter}
                        onChange={(e) => {
                          setBookingDateFilter(e.target.value);
                          setPage(1);
                        }}
                        aria-label="Filter Service Calls by booking date"
                      />

                      {bookingDateFilter && (
                        <button
                          type="button"
                          onClick={() => {
                            setBookingDateFilter("");
                            setPage(1);
                          }}
                          title="Clear booking date filter"
                        >
                          <FiX />
                        </button>
                      )}
                    </div>
                  </th>
                  <th>Called By</th>
                  <th>Customer Voice</th>
                  <th>Call Status</th>
                  <th className="rd-kit-followups-case-filter-header">
                    <div className="rd-kit-followups-header-filters">
                      <select
                        value={caseStatusId}
                        onChange={(e) => handleCaseStatusChange(e.target.value)}
                        aria-label="Filter by case status"
                      >
                        <option value="">All Case Statuses</option>

                        {caseStatuses.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.status_name}
                          </option>
                        ))}
                      </select>

                      <select
                        value={caseSubstatusId}
                        onChange={(e) =>
                          handleCaseSubstatusChange(e.target.value)
                        }
                        disabled={!caseStatusId}
                        aria-label="Filter by case substatus"
                      >
                        <option value="">All Substatuses</option>

                        {caseSubstatuses.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.substatus_name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </th>

                  <th>Contact</th>
                </tr>
              </thead>

              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={columnCount} className="rd-fd-empty">
                      <FiRefreshCw className="rd-fd-spin" />
                      Loading records...
                    </td>
                  </tr>
                ) : filteredFollowups.length === 0 ? (
                  <tr>
                    <td colSpan={columnCount} className="rd-fd-empty">
                      <FiFolder />
                      No {view === "closed" ? "closed" : "open"} calls found.
                    </td>
                  </tr>
                ) : (
                  filteredFollowups.map((item, index) => (
                    <tr key={item.id}>
                      <td className="number-col">
                        {(page - 1) * PAGE_LIMIT + index + 1}
                      </td>

                      <td>
                        <button
                          type="button"
                          className="rd-fd-chassis"
                          onClick={() =>
                            setSelectedChassis(item.chassis_number)
                          }
                          title="View chassis details"
                        >
                          {item.chassis_number || "—"}
                        </button>
                      </td>

                      <td className="date-cell">
                        {formatDate(item.contact_date)}
                      </td>

                      <td className="date-cell">
                        {formatDate(item.followup_date)}
                      </td>

                      <td className="date-cell booking-date">
                        {formatDate(item.booking_date)}
                      </td>

                      <td>
                        <span className="rd-kit-followups-called-by">
                          {item.updated_by_name
                            ? `${item.updated_by_name}${
                                item.updated_by_branch_short
                                  ? ` (${item.updated_by_branch_short})`
                                  : item.updated_by_branch_name
                                    ? ` (${item.updated_by_branch_name})`
                                    : ""
                              }`
                            : "—"}
                        </span>
                      </td>

                      <td className="voice-cell">
                        <span title={item.customer_voice || ""}>
                          {item.customer_voice || "—"}
                        </span>
                      </td>

                      <td>
                        <span
                          className={`rd-fd-call-status ${getStatusClass(
                            item.call_status,
                          )}`}
                        >
                          {item.call_status || "Not set"}
                        </span>
                      </td>

                      <td>
                        <div className="rd-fd-case-status">
                          <strong>{item.status_name || "Not set"}</strong>
                          {item.substatus_name && (
                            <small>{item.substatus_name}</small>
                          )}
                        </div>
                      </td>

                      <td>
                        {item.phone_number ? (
                          <a
                            className="rd-fd-phone"
                            href={`tel:${item.phone_number}`}
                            title={`Call ${item.phone_number}`}
                          >
                            <FiPhone />
                            {item.phone_number}
                          </a>
                        ) : (
                          <span className="rd-fd-muted">—</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* TABLE FOOTER */}
          <div className="rd-fd-footer">
            <span>
              Showing {filteredFollowups.length} of {pagination.total} records
            </span>

            <div className="rd-fd-pagination">
              <button
                type="button"
                disabled={page <= 1 || loading}
                onClick={() => setPage((p) => p - 1)}
                aria-label="Previous page"
              >
                <FiChevronLeft />
              </button>

              <span>
                Page {pagination.page || page} of {pagination.totalPages || 1}
              </span>

              <button
                type="button"
                disabled={
                  page >= pagination.totalPages ||
                  loading ||
                  pagination.totalPages === 0
                }
                onClick={() => setPage((p) => p + 1)}
                aria-label="Next page"
              >
                <FiChevronRight />
              </button>
            </div>
          </div>
        </div>
      ) : mainTab === "welcome" ? (
        <div className="rd-fd-workspace">
          <div className="rd-fd-navigation">
            <div className="rd-fd-view-tabs">
              <button
                type="button"
                className={welcomeView === "due" ? "active open" : ""}
                onClick={() => handleWelcomeViewChange("due")}
              >
                <FiFolder />
                <span>Open / Due</span>
                <b>{welcomeSummary.due}</b>
              </button>

              <button
                type="button"
                className={welcomeView === "completed" ? "active closed" : ""}
                onClick={() => handleWelcomeViewChange("completed")}
              >
                <FiCheckCircle />
                <span>Completed</span>
                <b>{welcomeSummary.completed}</b>
              </button>
            </div>

            <div className="rd-fd-toolbar">
              <div className="rd-fd-status-filters">
                {welcomeView === "due" ? (
                  [
                    { label: "All", value: "" },
                    { label: "Feedback", value: "Feedback" },
                    { label: "Concern", value: "Concern" },
                    { label: "Follow-up", value: "Follow-up" },
                  ].map((item) => (
                    <button
                      type="button"
                      key={item.value || "all"}
                      className={
                        welcomeStatusFilter === item.value ? "active" : ""
                      }
                      onClick={() => handleWelcomeStatusChange(item.value)}
                    >
                      {item.label}
                    </button>
                  ))
                ) : (
                  <span className="rd-fd-closed-label">
                    Showing Satisfied Welcome Calls
                  </span>
                )}
              </div>

              <div className="rd-fd-toolbar-right">
                {canFilterTelecallers && (
                  <select
                    className="rd-fd-user-filter"
                    value={updatedBy}
                    onChange={(e) => {
                      setUpdatedBy(e.target.value);
                      setPage(1);
                      setWelcomePage(1);
                    }}
                    aria-label="Filter by telecaller"
                  >
                    <option value="">
                      {isManager ? "All My Telecallers" : "All Users"}
                    </option>

                    {users.map((user) => (
                      <option key={getUserId(user)} value={getUserId(user)}>
                        {getUserDisplayName(user)}
                      </option>
                    ))}
                  </select>
                )}

                <div className="rd-fd-search">
                  <FiSearch />
                  <input
                    type="text"
                    placeholder="Search welcome calls..."
                    value={welcomeSearch}
                    onChange={(e) => setWelcomeSearch(e.target.value)}
                  />

                  {welcomeSearch && (
                    <button
                      type="button"
                      onClick={() => setWelcomeSearch("")}
                      title="Clear search"
                    >
                      <FiX />
                    </button>
                  )}
                </div>

                <div className="rd-fd-record-count">
                  <strong>{filteredWelcomeFollowups.length}</strong>
                  <span>/ {welcomePagination.total}</span>
                </div>
              </div>
            </div>
          </div>

          <div className="rd-fd-table-container">
            <table className="rd-fd-table rd-fd-welcome-table">
              <thead>
                <tr>
                  <th className="number-col">#</th>
                  <th>Chassis Number</th>
                  <th className="rd-fd-followup-date-header">
                    <div className="rd-fd-date-header-filter">
                      <span>Contact Date</span>
                      <input
                        type="date"
                        value={welcomeContactDateFilter}
                        onChange={(e) => {
                          setWelcomeContactDateFilter(e.target.value);
                          setWelcomePage(1);
                        }}
                        title="Filter by contact date"
                        aria-label="Filter Welcome Calls by contact date"
                      />
                      {welcomeContactDateFilter && (
                        <button
                          type="button"
                          onClick={() => {
                            setWelcomeContactDateFilter("");
                            setWelcomePage(1);
                          }}
                          title="Clear contact date filter"
                        >
                          <FiX />
                        </button>
                      )}
                    </div>
                  </th>

                  <th className="rd-fd-followup-date-header">
                    <div className="rd-fd-date-header-filter">
                      <span>Follow-up Date</span>
                      <input
                        type="date"
                        value={welcomeFollowupDateFilter}
                        onChange={(e) => {
                          setWelcomeFollowupDateFilter(e.target.value);
                          setWelcomePage(1);
                        }}
                        title="Filter by follow-up date"
                        aria-label="Filter Welcome Calls by follow-up date"
                      />
                      {welcomeFollowupDateFilter && (
                        <button
                          type="button"
                          onClick={() => {
                            setWelcomeFollowupDateFilter("");
                            setWelcomePage(1);
                          }}
                          title="Clear follow-up date filter"
                        >
                          <FiX />
                        </button>
                      )}
                    </div>
                  </th>
                  <th>Called By</th>
                  <th>Customer Voice</th>
                  <th>Welcome Status</th>
                  <th>Case Status</th>
                  <th>Contact</th>
                </tr>
              </thead>

              <tbody>
                {welcomeLoading ? (
                  <tr>
                    <td colSpan={9} className="rd-fd-empty">
                      <FiRefreshCw className="rd-fd-spin" />
                      Loading Welcome Calls...
                    </td>
                  </tr>
                ) : filteredWelcomeFollowups.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="rd-fd-empty">
                      <FiFolder />
                      No {welcomeView === "due" ? "open" : "completed"} Welcome
                      Calls found.
                    </td>
                  </tr>
                ) : (
                  filteredWelcomeFollowups.map((item, index) => (
                    <tr key={item.id}>
                      <td className="number-col">
                        {(welcomePage - 1) * PAGE_LIMIT + index + 1}
                      </td>

                      <td>
                        <button
                          type="button"
                          className="rd-fd-chassis"
                          onClick={() =>
                            setSelectedChassis(item.chassis_number)
                          }
                          title="View chassis details"
                        >
                          {item.chassis_number || "—"}
                        </button>
                      </td>

                      <td className="date-cell">
                        {formatDate(item.contact_date)}
                      </td>

                      <td className="date-cell">
                        {formatDate(item.followup_date)}
                      </td>

                      <td>
                        <span className="rd-kit-followups-called-by">
                          {item.updated_by_name || "—"}
                          {item.updated_by_branch_short
                            ? ` (${item.updated_by_branch_short})`
                            : item.updated_by_branch_name
                              ? ` (${item.updated_by_branch_name})`
                              : ""}
                        </span>
                      </td>

                      <td className="voice-cell">
                        <span title={item.customer_voice || ""}>
                          {item.customer_voice || "—"}
                        </span>
                      </td>

                      <td>
                        <span
                          className={`rd-fd-call-status ${getWelcomeStatusClass(
                            item.call_status,
                          )}`}
                        >
                          {item.call_status || "Not set"}
                        </span>
                      </td>

                      <td>
                        <div className="rd-fd-case-status">
                          <strong>{item.status_name || "Not set"}</strong>
                          {item.substatus_name && (
                            <small>{item.substatus_name}</small>
                          )}
                        </div>
                      </td>

                      <td>
                        {item.phone_number ? (
                          <a
                            className="rd-fd-phone"
                            href={`tel:${item.phone_number}`}
                          >
                            <FiPhone />
                            {item.phone_number}
                          </a>
                        ) : (
                          <span className="rd-fd-muted">—</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="rd-fd-footer">
            <span>
              Showing {filteredWelcomeFollowups.length} of{" "}
              {welcomePagination.total} records
            </span>

            <div className="rd-fd-pagination">
              <button
                type="button"
                disabled={welcomePage <= 1 || welcomeLoading}
                onClick={() => setWelcomePage((p) => p - 1)}
                aria-label="Previous page"
              >
                <FiChevronLeft />
              </button>

              <span>
                Page {welcomePagination.page || welcomePage} of{" "}
                {welcomePagination.totalPages || 1}
              </span>

              <button
                type="button"
                disabled={
                  welcomePage >= welcomePagination.totalPages ||
                  welcomeLoading ||
                  welcomePagination.totalPages === 0
                }
                onClick={() => setWelcomePage((p) => p + 1)}
                aria-label="Next page"
              >
                <FiChevronRight />
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="rd-fd-workspace">
          {/* SA VIEW NAVIGATION */}
          <div className="rd-fd-navigation">
            <div className="rd-fd-view-tabs">
              <button
                type="button"
                className={saView === "due" ? "active open" : ""}
                onClick={() => handleSAViewChange("due")}
              >
                <FiFolder />
                <span>Open / Due</span>
                <b>{saSummary.due}</b>
              </button>

              <button
                type="button"
                className={saView === "completed" ? "active closed" : ""}
                onClick={() => handleSAViewChange("completed")}
              >
                <FiCheckCircle />
                <span>Completed</span>
                <b>{saSummary.completed}</b>
              </button>
            </div>

            <div className="rd-fd-toolbar">
              <div className="rd-fd-status-filters">
                {saView === "due" ? (
                  [
                    { label: "All", value: "" },
                    { label: "Complaint", value: "Complaint" },
                    { label: "Follow-up", value: "Follow-up" },
                  ].map((item) => (
                    <button
                      type="button"
                      key={item.value || "all"}
                      className={saStatusFilter === item.value ? "active" : ""}
                      onClick={() => handleSAStatusChange(item.value)}
                    >
                      {item.label}
                    </button>
                  ))
                ) : (
                  <span className="rd-fd-closed-label">
                    Showing Closed SA Calls
                  </span>
                )}
              </div>

              <div className="rd-fd-toolbar-right">
                {canFilterTelecallers && (
                  <select
                    className="rd-fd-user-filter"
                    value={updatedBy}
                    onChange={(e) => {
                      setUpdatedBy(e.target.value);
                      setPage(1);
                      setWelcomePage(1);
                      setSAPage(1);
                    }}
                    aria-label="Filter SA Calls by telecaller"
                  >
                    <option value="">
                      {isManager ? "All My Telecallers" : "All Users"}
                    </option>

                    {users.map((user) => (
                      <option key={getUserId(user)} value={getUserId(user)}>
                        {getUserDisplayName(user)}
                      </option>
                    ))}
                  </select>
                )}

                <div className="rd-fd-search">
                  <FiSearch />

                  <input
                    type="text"
                    placeholder="Search SA calls..."
                    value={saSearch}
                    onChange={(e) => setSASearch(e.target.value)}
                  />

                  {saSearch && (
                    <button
                      type="button"
                      onClick={() => setSASearch("")}
                      title="Clear search"
                    >
                      <FiX />
                    </button>
                  )}
                </div>

                <div className="rd-fd-record-count">
                  <strong>{filteredSAFollowups.length}</strong>
                  <span>/ {saPagination.total}</span>
                </div>
              </div>
            </div>
          </div>

          {/* SA TABLE */}
          <div className="rd-fd-table-container">
            <table className="rd-fd-table rd-fd-welcome-table">
              <thead>
                <tr>
                  <th className="number-col">#</th>
                  <th>Chassis Number</th>

                  <th className="rd-fd-followup-date-header">
                    <div className="rd-fd-date-header-filter">
                      <span>Contact Date</span>

                      <input
                        type="date"
                        value={saContactDateFilter}
                        onChange={(e) => {
                          setSAContactDateFilter(e.target.value);
                          setSAPage(1);
                        }}
                        aria-label="Filter SA Calls by contact date"
                      />

                      {saContactDateFilter && (
                        <button
                          type="button"
                          onClick={() => {
                            setSAContactDateFilter("");
                            setSAPage(1);
                          }}
                          title="Clear contact date filter"
                        >
                          <FiX />
                        </button>
                      )}
                    </div>
                  </th>

                  <th className="rd-fd-followup-date-header">
                    <div className="rd-fd-date-header-filter">
                      <span>Follow-up Date</span>

                      <input
                        type="date"
                        value={saFollowupDateFilter}
                        onChange={(e) => {
                          setSAFollowupDateFilter(e.target.value);
                          setSAPage(1);
                        }}
                        aria-label="Filter SA Calls by follow-up date"
                      />

                      {saFollowupDateFilter && (
                        <button
                          type="button"
                          onClick={() => {
                            setSAFollowupDateFilter("");
                            setSAPage(1);
                          }}
                          title="Clear follow-up date filter"
                        >
                          <FiX />
                        </button>
                      )}
                    </div>
                  </th>

                  <th className="rd-fd-followup-date-header">
                    <div className="rd-fd-date-header-filter">
                      <span>Booking Date</span>

                      <input
                        type="date"
                        value={saBookingDateFilter}
                        onChange={(e) => {
                          setSABookingDateFilter(e.target.value);
                          setSAPage(1);
                        }}
                        aria-label="Filter SA Calls by booking date"
                      />

                      {saBookingDateFilter && (
                        <button
                          type="button"
                          onClick={() => {
                            setSABookingDateFilter("");
                            setSAPage(1);
                          }}
                          title="Clear booking date filter"
                        >
                          <FiX />
                        </button>
                      )}
                    </div>
                  </th>

                  <th>Called By</th>
                  <th>SA Status</th>
                  <th>SA Substatus</th>
                  <th>SA Call Status</th>
                  <th>SA Remarks</th>
                  <th>Contact</th>
                </tr>
              </thead>

              <tbody>
                {saLoading ? (
                  <tr>
                    <td colSpan={11} className="rd-fd-empty">
                      <FiRefreshCw className="rd-fd-spin" />
                      Loading SA Calls...
                    </td>
                  </tr>
                ) : filteredSAFollowups.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="rd-fd-empty">
                      <FiFolder />
                      No {saView === "due" ? "open" : "completed"} SA Calls
                      found.
                    </td>
                  </tr>
                ) : (
                  filteredSAFollowups.map((item, index) => (
                    <tr key={item.id}>
                      <td className="number-col">
                        {(saPage - 1) * PAGE_LIMIT + index + 1}
                      </td>

                      <td>
                        <button
                          type="button"
                          className="rd-fd-chassis"
                          onClick={() =>
                            setSelectedChassis(item.chassis_number)
                          }
                          title="View chassis details"
                        >
                          {item.chassis_number || "—"}
                        </button>
                      </td>

                      <td className="date-cell">
                        {formatDate(item.contact_date)}
                      </td>

                      <td className="date-cell">
                        {formatDate(item.followup_date)}
                      </td>

                      <td className="date-cell booking-date">
                        {formatDate(item.booking_date)}
                      </td>

                      <td>
                        <span className="rd-kit-followups-called-by">
                          {item.updated_by_name || "—"}
                          {item.updated_by_branch_short
                            ? ` (${item.updated_by_branch_short})`
                            : item.updated_by_branch_name
                              ? ` (${item.updated_by_branch_name})`
                              : ""}
                        </span>
                      </td>

                      <td>
                        <div className="rd-fd-case-status">
                          <strong>{item.status_name || "Not set"}</strong>
                        </div>
                      </td>

                      <td>
                        <div className="rd-fd-case-status">
                          <small>{item.substatus_name || "—"}</small>
                        </div>
                      </td>

                      <td>
                        <span
                          className={`rd-fd-call-status ${getStatusClass(
                            item.call_status,
                          )}`}
                        >
                          {item.call_status || "Not set"}
                        </span>
                      </td>

                      <td className="voice-cell">
                        <span title={item.sa_remarks || ""}>
                          {item.sa_remarks || "—"}
                        </span>
                      </td>

                      <td>
                        {item.phone_number ? (
                          <a
                            className="rd-fd-phone"
                            href={`tel:${item.phone_number}`}
                          >
                            <FiPhone />
                            {item.phone_number}
                          </a>
                        ) : (
                          <span className="rd-fd-muted">—</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* SA PAGINATION */}
          <div className="rd-fd-footer">
            <span>
              Showing {filteredSAFollowups.length} of {saPagination.total}{" "}
              records
            </span>

            <div className="rd-fd-pagination">
              <button
                type="button"
                disabled={saPage <= 1 || saLoading}
                onClick={() => setSAPage((p) => p - 1)}
                aria-label="Previous page"
              >
                <FiChevronLeft />
              </button>

              <span>
                Page {saPagination.page || saPage} of{" "}
                {saPagination.totalPages || 1}
              </span>

              <button
                type="button"
                disabled={
                  saPage >= saPagination.totalPages ||
                  saLoading ||
                  saPagination.totalPages === 0
                }
                onClick={() => setSAPage((p) => p + 1)}
                aria-label="Next page"
              >
                <FiChevronRight />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* EXISTING CHASSIS DETAILS MODAL */}
      {selectedChassis && (
        <ChassisDetailsModal
          chassisNumber={selectedChassis}
          onClose={() => setSelectedChassis(null)}
        />
      )}
    </div>
  );
}

export default FollowupDashboard;
