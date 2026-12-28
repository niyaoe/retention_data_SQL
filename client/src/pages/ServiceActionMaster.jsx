import { useEffect, useRef, useState } from "react";
import {
  FiRefreshCw,
  FiChevronLeft,
  FiChevronRight,
  FiSearch,
  FiLayers,
  FiX,
} from "react-icons/fi";

import api from "../services/api";
import "./ServiceActionMaster.css";
import ChassisDetailsModal from "../components/ChassisDetailsModal";

function ServiceActionMaster() {
  const [records, setRecords] = useState([]);
  const [pagination, setPagination] = useState({
    total: 0,
    page: 1,
    limit: 25,
    totalPages: 0,
  });

  const [search, setSearch] = useState("");
  const [complaintCode, setComplaintCode] = useState("");
  const [complaintDescription, setComplaintDescription] = useState("");
  const [locationName, setLocationName] = useState("");
  const [subSegment, setSubSegment] = useState("");
  const [modelName, setModelName] = useState("");
  const [locationOptions, setLocationOptions] = useState([]);
  const [subSegmentOptions, setSubSegmentOptions] = useState([]);
  const [modelNameOptions, setModelNameOptions] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedChassis, setSelectedChassis] = useState(null);

  const requestId = useRef(0);
  const filterInitialized = useRef(false);

  const fetchRecords = async (
    page = 1,
    searchValue = search,
    codeValue = complaintCode,
    descriptionValue = complaintDescription,
    locationValue = locationName,
    subSegmentValue = subSegment,
    modelNameValue = modelName,
  ) => {
    const currentRequest = ++requestId.current;

    try {
      setLoading(true);
      setError("");

      const response = await api.get("/service-action/master", {
        params: {
          page,
          limit: 25,
          search: searchValue.trim(),
          complaintCode: codeValue.trim(),
          complaintDescription: descriptionValue.trim(),
          locationName: locationValue.trim(),
          subSegment: subSegmentValue.trim(),
          modelName: modelNameValue.trim(),
        },
      });

      // Ignore older responses if a newer request has started.
      if (currentRequest !== requestId.current) return;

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
      if (currentRequest !== requestId.current) return;

      setError(
        err.response?.data?.message ||
          "Unable to load Service Action Master records",
      );
    } finally {
      if (currentRequest === requestId.current) {
        setLoading(false);
      }
    }
  };

  // Initial load.
  useEffect(() => {
    fetchRecords(1, "", "", "", "", "", "");
  }, []);

  useEffect(() => {
    const fetchFilterOptions = async () => {
      try {
        const response = await api.get("/service-action/master/filters");

        setLocationOptions(response.data.locations || []);
        setSubSegmentOptions(response.data.subSegments || []);
        setModelNameOptions(response.data.modelNames || []);
      } catch (error) {
        console.error("Failed to load filter options:", error);
      }
    };

    fetchFilterOptions();
  }, []);
  // Debounced header filters.
  useEffect(() => {
    if (!filterInitialized.current) {
      filterInitialized.current = true;
      return;
    }

    const timer = setTimeout(() => {
      fetchRecords(
        1,
        search,
        complaintCode,
        complaintDescription,
        locationName,
        subSegment,
        modelName,
      );
    }, 350);

    return () => clearTimeout(timer);
  }, [
    complaintCode,
    complaintDescription,
    locationName,
    subSegment,
    modelName,
  ]);

  const handleSearch = (event) => {
    event.preventDefault();
    fetchRecords(1, search, complaintCode, complaintDescription);
  };

  const clearComplaintFilters = () => {
    setComplaintCode("");
    setComplaintDescription("");
    setLocationName("");
    setSubSegment("");
    setModelName("");
  };
  const formatDate = (value) => {
    if (!value) return "—";

    const raw = String(value).slice(0, 10);
    const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);

    if (match) return `${match[3]}/${match[2]}/${match[1]}`;

    const parsed = new Date(value);

    return Number.isNaN(parsed.getTime())
      ? String(value)
      : parsed.toLocaleDateString("en-IN");
  };

  const total = Number(pagination.total || 0);
  const currentPage = Number(pagination.page || 1);
  const pageLimit = Number(pagination.limit || 25);
  const totalPages = Number(pagination.totalPages || 0);

  const startRecord = total ? (currentPage - 1) * pageLimit + 1 : 0;

  const endRecord = Math.min(currentPage * pageLimit, total);

  const hasComplaintFilters =
    complaintCode.trim() ||
    complaintDescription.trim() ||
    locationName.trim() ||
    subSegment.trim() ||
    modelName.trim();

  return (
    <section className="rd-kit-service-action-master">
      <div className="rd-kit-service-action-master-header">
        <div className="rd-kit-service-action-master-title">
          <div className="rd-kit-service-action-master-breadcrumb">
            DATA MANAGEMENT / SERVICE ACTION
          </div>

          <h2>Service Action Master</h2>

          <p>Unique chassis with all linked complaint codes and descriptions</p>
        </div>

        <div className="rd-kit-service-action-master-tools">
          <div className="rd-kit-service-action-master-total">
            <span>Unique Chassis</span>
            <strong>{total.toLocaleString("en-IN")}</strong>
          </div>

          <form
            className="rd-kit-service-action-master-search"
            onSubmit={handleSearch}
          >
            <FiSearch />

            <input
              type="search"
              placeholder="Search chassis, complaint, location, model..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />

            <button type="submit">Search</button>
          </form>

          <button
            type="button"
            className="rd-kit-service-action-master-refresh"
            onClick={() =>
              fetchRecords(
                currentPage,
                search,
                complaintCode,
                complaintDescription,
              )
            }
            disabled={loading}
            title="Refresh"
          >
            <FiRefreshCw
              className={loading ? "rd-kit-service-action-master-spin" : ""}
            />
            Refresh
          </button>
        </div>
      </div>

      <div className="rd-kit-service-action-master-card">
        {loading ? (
          <div className="rd-kit-service-action-master-message">
            <FiRefreshCw className="rd-kit-service-action-master-spin" />
            Loading Service Action Master...
          </div>
        ) : error ? (
          <div className="rd-kit-service-action-master-error">
            {error}

            <button
              type="button"
              onClick={() =>
                fetchRecords(
                  currentPage,
                  search,
                  complaintCode,
                  complaintDescription,
                )
              }
            >
              Retry
            </button>
          </div>
        ) : (
          <div className="rd-kit-service-action-master-scroll">
            <table className="rd-kit-service-action-master-table">
              <thead>
                <tr>
                  <th className="sam-chassis-col">Chassis Number</th>

                  <th className="sam-complaints-col">
                    <div className="sam-complaint-header">
                      <div className="sam-complaint-header-title">
                        <span>Complaint Codes &amp; Descriptions</span>

                        {hasComplaintFilters && (
                          <button
                            type="button"
                            className="sam-clear-filters"
                            onClick={clearComplaintFilters}
                            title="Clear complaint filters"
                          >
                            <FiX />
                            Clear
                          </button>
                        )}
                      </div>

                      <div className="sam-header-filters">
                        <input
                          type="search"
                          placeholder="Filter complaint code..."
                          value={complaintCode}
                          onChange={(event) =>
                            setComplaintCode(event.target.value)
                          }
                          onKeyDown={(event) => {
                            if (event.key === "Enter") {
                              event.preventDefault();
                            }
                          }}
                        />

                        <input
                          type="search"
                          placeholder="Filter complaint description..."
                          value={complaintDescription}
                          onChange={(event) =>
                            setComplaintDescription(event.target.value)
                          }
                          onKeyDown={(event) => {
                            if (event.key === "Enter") {
                              event.preventDefault();
                            }
                          }}
                        />
                      </div>
                    </div>
                  </th>

                  <th>
                    <div className="sam-master-filter">
                      <span>Location Name</span>

                      <select
                        value={locationName}
                        onChange={(e) => setLocationName(e.target.value)}
                      >
                        <option value="">All Locations</option>
                        {locationOptions.map((location) => (
                          <option key={location} value={location}>
                            {location}
                          </option>
                        ))}
                      </select>
                    </div>
                  </th>

                  <th>
                    <div className="sam-master-filter">
                      <span>Model Name</span>

                      <select
                        value={modelName}
                        onChange={(e) => setModelName(e.target.value)}
                      >
                        <option value="">All Models</option>

                        {modelNameOptions.map((model) => (
                          <option key={model} value={model}>
                            {model}
                          </option>
                        ))}
                      </select>
                    </div>
                  </th>

                  <th>
                    <div className="sam-master-filter">
                      <span>Subsegment</span>

                      <select
                        value={subSegment}
                        onChange={(e) => setSubSegment(e.target.value)}
                      >
                        <option value="">All Subsegments</option>
                        {subSegmentOptions.map((segment) => (
                          <option key={segment} value={segment}>
                            {segment}
                          </option>
                        ))}
                      </select>
                    </div>
                  </th>

                  <th>Segment</th>
                  <th>Release Date</th>
                </tr>
              </thead>

              <tbody>
                {records.length ? (
                  records.map((record) => (
                    <tr key={record.chassis}>
                      <td>
                        <button
                          type="button"
                          className="sam-chassis sam-chassis-clickable"
                          onClick={() => setSelectedChassis(record.chassis)}
                          title="View chassis details"
                        >
                          {record.chassis}
                        </button>
                      </td>

                      <td className="sam-complaints-col">
                        {record.complaints?.length ? (
                          <div className="sam-complaints">
                            {record.complaints.map((complaint, index) => (
                              <div
                                className="sam-complaint-item"
                                key={`${complaint.complaintCode || "code"}-${index}`}
                              >
                                <span className="sam-complaint-code">
                                  {complaint.complaintCode || "No code"}
                                </span>

                                <span
                                  className="sam-complaint-description"
                                  title={complaint.complaintDescription || ""}
                                >
                                  {complaint.complaintDescription ||
                                    "No description"}
                                </span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <span className="sam-empty">No complaints</span>
                        )}
                      </td>

                      <td title={record.location_name || ""}>
                        {record.location_name || "—"}
                      </td>

                      <td title={record.model_name || ""}>
                        {record.model_name || "—"}
                      </td>

                      <td title={record.sub_segment || ""}>
                        {record.sub_segment || "—"}
                      </td>

                      <td>{record.segment || "—"}</td>

                      <td className="sam-date">
                        {formatDate(record.release_date)}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td
                      colSpan={7}
                      className="rd-kit-service-action-master-empty"
                    >
                      <FiLayers />
                      No Service Action Master records found
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="rd-kit-service-action-master-pagination">
        <span>
          Showing {startRecord.toLocaleString("en-IN")}–
          {endRecord.toLocaleString("en-IN")} of {total.toLocaleString("en-IN")}{" "}
          unique chassis
        </span>

        <div className="rd-kit-service-action-master-pagination-buttons">
          <button
            type="button"
            disabled={loading || currentPage <= 1}
            onClick={() =>
              fetchRecords(
                currentPage - 1,
                search,
                complaintCode,
                complaintDescription,
              )
            }
          >
            <FiChevronLeft />
            Previous
          </button>

          <button
            type="button"
            disabled={loading || currentPage >= totalPages}
            onClick={() =>
              fetchRecords(
                currentPage + 1,
                search,
                complaintCode,
                complaintDescription,
              )
            }
          >
            Next
            <FiChevronRight />
          </button>
        </div>
      </div>

      {selectedChassis && (
        <ChassisDetailsModal
          chassisNumber={selectedChassis}
          onClose={() => setSelectedChassis(null)}
        />
      )}
    </section>
  );
}

export default ServiceActionMaster;
