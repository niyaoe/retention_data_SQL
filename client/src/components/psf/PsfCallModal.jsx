
import { useEffect, useState } from "react";
import api from "../../services/api";
import "./PsfCallModal.css";

const localToday = () => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const get = (type) => parts.find((p) => p.type === type)?.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
};

const dateValue = (value) => (value ? String(value).substring(0, 10) : "");

const satisfactionOptions = [
  "Very Satisfied",
  "Satisfied",
  "Neutral",
  "Dissatisfied",
  "Very Dissatisfied",
];

const makeForm = (record) => ({
  ownerMobile: record.owner_mobile || "",
  pincode: record.pincode || "",
  firstCallDate: dateValue(record.first_call_date),
  secondFollowUpDate: dateValue(record.second_follow_up_date),
  thirdFollowUpDate: dateValue(record.third_follow_up_date),
  whatsAppBot: record.whatsapp_bot || "",
  rating: record.rating ?? "",
  serviceAdvisorBehaviour: record.service_advisor_behaviour || "",
  advisorExplanation: record.advisor_explanation || "",
  vehicleCleanliness: record.vehicle_cleanliness || "",
  qualityOfWork: record.quality_of_work || "",
  waitingAreaFacilities: record.waiting_area_facilities || "",
  deliveryAtPromisedTime: record.delivery_at_promised_time || "",
  voc: record.voc || "",

  concernTypeId: record.type_of_concern_id
    ? String(record.type_of_concern_id)
    : "",

  complaintStatus: record.complaint_status || "",
  crmCxmRemarks: record.crm_cxm_remarks || "",
  messageToBeSent: record.message_to_be_sent || "",

  callDate: localToday(),
  followupDate: "",
  phoneNumber: record.user_mobile || record.owner_mobile || "",
  customerVoice: "",
  callRemarks: "",
});

export default function PsfCallModal({ record, onClose, onSaved }) {
  const [form, setForm] = useState(() => makeForm(record));
  const [types, setTypes] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setForm(makeForm(record));
    setError("");
  }, [record]);

  useEffect(() => {
    let active = true;

    api
      .get("/psf/concern-types")
      .then((response) => {
        if (!active) return;

        const activeTypes = (response.data.data || []).filter(
          (item) => item.is_active === 1 || item.is_active === true,
        );

        setTypes(activeTypes);
      })
      .catch((e) => {
        if (active) {
          setError(
            e.response?.data?.message || "Unable to load concern types.",
          );
        }
      });

    return () => {
      active = false;
    };
  }, []);

  const setField = (key) => (event) => {
    setForm((previous) => ({
      ...previous,
      [key]: event.target.value,
    }));
  };

  const concernSections = ["Closed", "Open", "Pending"];

  const groupedConcerns = concernSections.map((section) => ({
    section,
    concerns: types.filter(
      (item) =>
        String(item.section || "").toLowerCase() === section.toLowerCase(),
    ),
  }));

  const handleSave = async (event) => {
    event.preventDefault();
    setError("");

    // Validation
    const ownerMobile = form.ownerMobile.trim();
    const pincode = form.pincode.trim();

    if (!/^\d{10}$/.test(ownerMobile)) {
      setError("Owner mobile must contain exactly 10 digits.");
      return;
    }

    if (!/^\d{6}$/.test(pincode)) {
      setError("Pincode must contain exactly 6 digits.");
      return;
    }

    if (!form.firstCallDate) {
      setError("First call date is required.");
      return;
    }

    if (!form.callDate) {
      setError("Call date is required.");
      return;
    }

    if (form.followupDate && form.followupDate < form.callDate) {
      setError("Follow-up date cannot be before interaction date.");
      return;
    }

    if (
      form.rating !== "" &&
      (!Number.isInteger(Number(form.rating)) ||
        Number(form.rating) < 1 ||
        Number(form.rating) > 10)
    ) {
      setError("Rating must be between 1 and 10.");
      return;
    }

    setSaving(true);

    try {
      // 1. Update ordinary PSF record fields.
      // Do not update concern/status/message here.
      // Those fields are handled by the call API so history is accurate.
      const recordPayload = {
        ownerMobile,
        pincode,

        firstCallDate: form.firstCallDate || null,
        secondFollowUpDate: form.secondFollowUpDate || null,
        thirdFollowUpDate: form.thirdFollowUpDate || null,

        whatsappBot: form.whatsAppBot,

        rating: form.rating === "" ? null : Number(form.rating),

        serviceAdvisorBehaviour: form.serviceAdvisorBehaviour,
        advisorExplanation: form.advisorExplanation,
        vehicleCleanliness: form.vehicleCleanliness,
        qualityOfWork: form.qualityOfWork,
        waitingAreaFacilities: form.waitingAreaFacilities,
        deliveryAtPromisedTime: form.deliveryAtPromisedTime,

        voc: form.voc,
        crmCxmRemarks: form.crmCxmRemarks,
      };

      await api.put(`/psf/records/${record.id}`, recordPayload);

      // 2. Record interaction and any follow-up.
      // Backend automatically determines Call / Follow-up.
      // Include null values so clearing a field is recorded too.
      const callPayload = {
        callDate: form.callDate,
        followupDate: form.followupDate || null,

        phoneNumber: form.phoneNumber.trim(),
        customerVoice: form.customerVoice,
        remarks: form.callRemarks,

        concernTypeId: form.concernTypeId
          ? Number(form.concernTypeId)
          : null,

        complaintStatus: form.complaintStatus || null,
        messageToBeSent: form.messageToBeSent || null,
      };

      await api.post(
        `/psf/records/${record.id}/call`,
        callPayload,
      );

      await onSaved();
    } catch (e) {
      setError(
        e.response?.data?.message ||
          "Unable to save PSF record or follow-up.",
      );
    } finally {
      setSaving(false);
    }
  };

  const field = (label, name, control, full = false) => (
    <div
      className={`psf-edit-aero-field ${
        full ? "psf-edit-aero-field-full" : ""
      }`}
      key={name}
    >
      <label>{label}</label>
      {control}
    </div>
  );

  const input = (name, type = "text", props = {}) => (
    <input
      type={type}
      name={name}
      value={form[name]}
      onChange={setField(name)}
      {...props}
    />
  );

  const select = (name, options, placeholder = "Select Status") => (
    <select
      name={name}
      value={form[name]}
      onChange={setField(name)}
    >
      <option value="">{placeholder}</option>

      {options.map((option) => (
        <option key={option} value={option}>
          {option}
        </option>
      ))}
    </select>
  );

  const textarea = (name, rows = 3) => (
    <textarea
      name={name}
      rows={rows}
      value={form[name]}
      onChange={setField(name)}
    />
  );

  if (!record) return null;

  return (
    <div
      className="psf-edit-aero-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) {
          onClose();
        }
      }}
    >
      <div className="psf-edit-aero-modal">
        <div className="psf-edit-aero-titlebar">
          <div className="psf-edit-aero-title">
            PSF Record &amp; Follow-up
          </div>

          <button
            className="psf-edit-aero-close"
            type="button"
            onClick={onClose}
            disabled={saving}
            title="Close"
          >
            ×
          </button>
        </div>

        <div className="psf-edit-aero-body">
          {/* Record information */}
          <div className="psf-edit-aero-record-info">
            {[
              ["RO Number", record.ro_number],
              ["Customer", record.customer_name],
              ["Registration", record.registration_number],
              ["Branch", record.branch_short || record.branch_name],
              ["Model", record.model],
              ["Service Type", record.service_type],
              ["Service Advisor", record.service_advisor_name],
              ["Complaint Status", record.complaint_status],
            ].map(([label, value]) => (
              <div className="psf-edit-aero-record-item" key={label}>
                <span className="psf-edit-aero-record-label">
                  {label}
                </span>

                <span className="psf-edit-aero-record-value">
                  {value || "—"}
                </span>
              </div>
            ))}
          </div>

          <form
            className="psf-edit-aero-form"
            onSubmit={handleSave}
          >
            {/* PSF editable fields */}
            <div className="psf-edit-aero-fields">
              {field(
                <>
                  Owner Mobile <span className="psf-required">*</span>
                </>,
                "ownerMobile",
                input("ownerMobile", "tel", {
                  required: true,
                  autoComplete: "tel",
                  maxLength: 10,
                  inputMode: "numeric",
                }),
              )}

              {field(
                <>
                  Pincode <span className="psf-required">*</span>
                </>,
                "pincode",
                input("pincode", "text", {
                  required: true,
                  maxLength: 6,
                  inputMode: "numeric",
                }),
              )}

              {field(
                <>
                  1st Call Date <span className="psf-required">*</span>
                </>,
                "firstCallDate",
                input("firstCallDate", "date", {
                  required: true,
                }),
              )}

              {field(
                "2nd Follow-up Date",
                "secondFollowUpDate",
                input("secondFollowUpDate", "date"),
              )}

              {field(
                "3rd Follow-up Date",
                "thirdFollowUpDate",
                input("thirdFollowUpDate", "date"),
              )}

              {field(
                "WhatsApp Bot",
                "whatsAppBot",
                select("whatsAppBot", ["Yes", "No"]),
              )}

              {field(
                "Rating",
                "rating",
                <select
                  name="rating"
                  value={form.rating}
                  onChange={setField("rating")}
                >
                  <option value="">Rating</option>

                  {Array.from(
                    { length: 10 },
                    (_, index) => 10 - index,
                  ).map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>,
              )}

              {[
                ["Service Advisor Behaviour", "serviceAdvisorBehaviour"],
                ["Advisor Explanation", "advisorExplanation"],
                ["Vehicle Cleanliness", "vehicleCleanliness"],
                ["Quality of Work", "qualityOfWork"],
                ["Waiting Area Facilities", "waitingAreaFacilities"],
                ["Delivery at Promised Time", "deliveryAtPromisedTime"],
              ].map(([label, name]) =>
                field(
                  label,
                  name,
                  select(name, satisfactionOptions),
                ),
              )}

              {field("VOC", "voc", textarea("voc"), true)}

              {field(
                "Type of Concern",
                "concernTypeId",
                <select
                  name="concernTypeId"
                  className="psf-concern-select"
                  value={form.concernTypeId}
                  onChange={setField("concernTypeId")}
                >
                  <option value="">Select Type of Concern</option>

                  {groupedConcerns.map(({ section, concerns }) => (
                    <optgroup
                      key={section}
                      label={section}
                      className={`concern-group-${section.toLowerCase()}`}
                    >
                      {concerns.map((concern) => (
                        <option
                          key={concern.id}
                          value={concern.id}
                          className={`concern-option-${section.toLowerCase()}`}
                        >
                          {concern.name}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>,
              )}

              {field(
                "Complaint Status",
                "complaintStatus",
                select("complaintStatus", ["Open", "Closed"]),
              )}

              {field(
                "CRM/CXM Remarks",
                "crmCxmRemarks",
                textarea("crmCxmRemarks"),
                true,
              )}

              {field(
                "Message to be Sent",
                "messageToBeSent",
                select("messageToBeSent", ["Yes", "No"]),
              )}
            </div>

            {/* Customer call and follow-up */}
            <div className="psf-followup-heading">
              <span>Customer Call &amp; Follow-up</span>
              <small>Record interaction and assign follow-up</small>
            </div>

            <div className="psf-edit-aero-fields">
              {field(
                "Call Date",
                "callDate",
                input("callDate", "date", {
                  required: true,
                }),
              )}

              {field(
                "Phone Number",
                "phoneNumber",
                input("phoneNumber", "tel", {
                  maxLength: 10,
                  inputMode: "numeric",
                }),
              )}

              {field(
                "Follow-up Date",
                "followupDate",
                input("followupDate", "date", {
                  min: form.callDate || undefined,
                }),
              )}

              {field(
                "Customer Voice",
                "customerVoice",
                textarea("customerVoice"),
                true,
              )}

              {field(
                "Call Remarks",
                "callRemarks",
                textarea("callRemarks"),
                true,
              )}
            </div>

            <div className="psf-followup-note">
              {form.followupDate
                ? "A pending follow-up will be created and assigned to the logged-in employee."
                : "No follow-up date selected. The interaction will be recorded without creating a new follow-up."}
            </div>

            {/* Error message */}
            {error && (
              <p
                className="psf-edit-aero-message psf-error-message"
                role="alert"
              >
                {error}
              </p>
            )}

            {/* Sticky action buttons */}
            <div className="psf-edit-aero-actions">
              <button
                className="psf-edit-aero-button"
                type="submit"
                disabled={saving}
              >
                {saving ? "Saving..." : "Save Changes"}
              </button>

              <button
                className="psf-edit-aero-button"
                type="button"
                onClick={onClose}
                disabled={saving}
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
