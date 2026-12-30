import { useEffect, useState } from "react";
import api from "../../services/api";
import "./PsfCallHistoryModal.css";
const fmt = (v) =>
  v
    ? new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Kolkata",
        day: "2-digit",
        month: "short",
        year: "numeric",
      }).format(new Date(v))
    : "—";
export default function PsfCallHistoryModal({ record, onClose }) {
  const [items, setItems] = useState([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    api
      .get(`/psf/records/${record.id}/history`)
      .then((r) => {
        if (live) setItems(r.data.data || []);
      })
      .catch((e) => {
        if (live)
          setError(e.response?.data?.message || "Unable to load history");
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [record.id]);
  return (
    <div
      className="psf-backdrop"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="psf-history-dialog" role="dialog" aria-modal="true">
        <header className="psf-dialog-head">
          <div>
            <small>PSF ACTIVITY</small>
            <h4>Call history</h4>
            <span>
              {record.customer_name || "Customer"} · {record.chassis_no || "—"}
            </span>
          </div>
          <button className="btn-close" onClick={onClose} />
        </header>
        <div className="psf-history-content">
          {loading ? (
            <p className="text-center text-muted p-4">Loading…</p>
          ) : error ? (
            <div className="alert alert-danger">{error}</div>
          ) : !items.length ? (
            <p className="text-center text-muted p-4">No call history found.</p>
          ) : (
            items.map((h) => (
              <article className="psf-history-entry" key={h.id}>
                <div className="d-flex justify-content-between gap-2">
                  <b>{h.action_type}</b>
                  <small>{fmt(h.call_date || h.created_at)}</small>
                </div>
                <small>
                  Handled by: {h.handled_by_name || "—"} · Concern:{" "}
                  {h.new_concern_name || "—"} · Status:{" "}
                  {h.new_complaint_status || "—"}
                </small>
                {h.phone_number && (
                  <p>
                    <b>Phone:</b> {h.phone_number}
                  </p>
                )}
                {h.customer_voice && (
                  <p>
                    <b>Customer voice:</b> {h.customer_voice}
                  </p>
                )}
                {h.remarks && (
                  <p>
                    <b>Remarks:</b> {h.remarks}
                  </p>
                )}
                {h.message_to_be_sent && (
                  <p>
                    <b>Message:</b> {h.message_to_be_sent}
                  </p>
                )}
                {h.followup_date && (
                  <div className="psf-history-followup">
                    Follow-up {fmt(h.followup_date)} · {h.followup_status} ·
                    Assigned to {h.followup_assigned_to_name || "—"}
                  </div>
                )}
              </article>
            ))
          )}
        </div>
        <footer className="psf-dialog-foot">
          <button className="btn btn-secondary btn-sm" onClick={onClose}>
            Close
          </button>
        </footer>
      </div>
    </div>
  );
}
