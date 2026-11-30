import { useEffect, useMemo, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { toast } from "react-toastify";
import { Check, Clock3, GraduationCap, Mail, MessageSquareText, RefreshCw, Search, UsersRound, X } from "lucide-react";
import { fetchTeacherRequestHistory, fetchTeacherRequests, respondToTeacherRequest } from "../../store/slices/teacherSlice";
import "./PendingRequests.css";

const initials = (name = "Student") => name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
const dateLabel = (value) => value ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(value)) : "Date unavailable";

export default function PendingRequests() {
  const dispatch = useDispatch();
  const { pendingRequests = [], requestsLoading, requestActionId, requestsError } = useSelector((state) => state.teacher || {});
  const { requestHistory = [], historyLoading, historyError } = useSelector((state) => state.teacher || {});
  const [query, setQuery] = useState("");
  const [view, setView] = useState("pending");

  useEffect(() => { dispatch(fetchTeacherRequests()); dispatch(fetchTeacherRequestHistory()); }, [dispatch]);

  const visibleRequests = view === "pending" ? pendingRequests : requestHistory;
  const filteredRequests = useMemo(() => {
    const term = query.trim().toLowerCase();
    return visibleRequests.filter((request) => {
      const student = request.student || {};
      return !term || [student.name, student.email, student.department, request.message, request.project?.title]
        .some((value) => String(value || "").toLowerCase().includes(term));
    });
  }, [visibleRequests, query]);

  const handleAction = async (request, action) => {
    const studentName = request.student?.name || "the student";
    try {
      await dispatch(respondToTeacherRequest({ requestId: request._id, action })).unwrap();
      dispatch(fetchTeacherRequestHistory());
      toast.success(action === "accept" ? `${studentName} has been assigned to you.` : `Request from ${studentName} declined.`);
    } catch (error) { toast.error(error || "Could not update this request."); }
  };

  return <main className="teacher-requests">
    <header className="tr-header"><div><span className="tr-kicker"><GraduationCap size={14} /> FACULTY FIELDNOTES / INBOX</span><h1>Supervision requests</h1><p>Review each student’s introduction and decide whether their project is a good fit.</p></div><button type="button" className="tr-refresh" onClick={() => dispatch(fetchTeacherRequests())} disabled={requestsLoading}><RefreshCw size={15} className={requestsLoading ? "tr-spinning" : ""} /> Refresh</button></header>

    <section className="tr-overview" aria-label="Request summary"><span className="tr-overview-icon"><Clock3 size={19} /></span><div><small>AWAITING YOUR RESPONSE</small><strong>{pendingRequests.length}</strong><span>{pendingRequests.length === 1 ? "student request" : "student requests"}</span></div><span className="tr-overview-note">Thoughtful matches<br />start with a conversation.</span></section>

    <section className="tr-list-section" aria-label="Teacher supervisor requests"><div className="tr-list-heading"><div><span className="tr-kicker">THE INBOX</span><h2>{view === "pending" ? "New introductions" : "Request history"}</h2></div><span className="tr-count">{filteredRequests.length} shown</span></div>
      <div className="tr-view-switch" role="tablist" aria-label="Request views"><button type="button" role="tab" aria-selected={view === "pending"} className={view === "pending" ? "is-active" : ""} onClick={() => { setView("pending"); setQuery(""); }}>Pending <b>{pendingRequests.length}</b></button><button type="button" role="tab" aria-selected={view === "history"} className={view === "history" ? "is-active" : ""} onClick={() => { setView("history"); setQuery(""); }}>History <b>{requestHistory.length}</b></button></div>
      <label className="tr-search"><Search size={17} /><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search student, department, or message" /></label>
      {(view === "pending" ? requestsLoading : historyLoading) && !visibleRequests.length ? <div className="tr-state" role="status"><span className="tr-loader" />Loading {view === "pending" ? "requests" : "history"}…</div>
        : (view === "pending" ? requestsError : historyError) && !visibleRequests.length ? <div className="tr-state tr-state--error" role="alert"><strong>{view === "pending" ? "Requests" : "History"} could not be loaded</strong><p>{view === "pending" ? requestsError : historyError}</p><button type="button" onClick={() => dispatch(view === "pending" ? fetchTeacherRequests() : fetchTeacherRequestHistory())}>Try again</button></div>
        : !filteredRequests.length ? <div className="tr-state"><span className="tr-empty-icon"><UsersRound size={22} /></span><strong>{visibleRequests.length ? "No requests match your search" : view === "pending" ? "Your inbox is clear" : "No previous decisions yet"}</strong><p>{visibleRequests.length ? "Try another name, department, or phrase." : view === "pending" ? "New student introductions will appear here." : "Requests you accept or decline will be recorded here."}</p>{visibleRequests.length > 0 && <button type="button" onClick={() => setQuery("")}>Clear search</button>}</div>
        : <div className="tr-cards">{filteredRequests.map((request) => {
          const student = request.student || {};
          const busy = requestActionId === request._id;
          return <article className="tr-card" key={request._id}>
            <div className="tr-card-top"><span><Clock3 size={13} /> RECEIVED {dateLabel(request.createdAt)}</span><span className={request.status === "accepted" ? "tr-pending tr-pending--accepted" : request.status === "rejected" ? "tr-pending tr-pending--rejected" : "tr-pending"}>{request.status || "pending"}</span></div>
            <div className="tr-student"><span className="tr-avatar">{initials(student.name)}</span><div><h3>{student.name || "Student"}</h3><span>{student.department || "Department not provided"}</span></div>{student.email && <a className="tr-email" href={`mailto:${student.email}`} aria-label={`Email ${student.name}`}><Mail size={15} /></a>}</div>
            <div className="tr-message"><span className="tr-message-label"><MessageSquareText size={14} /> STUDENT INTRODUCTION</span><p>{request.message}</p></div>
            {request.project?.title && <div className="tr-project"><small>PROJECT IDEA</small><strong>{request.project.title}</strong>{request.project.description && <p>{request.project.description}</p>}</div>}
            {view === "pending" ? <footer className="tr-actions"><span>Review this request</span><div><button type="button" className="tr-decline" onClick={() => handleAction(request, "reject")} disabled={busy}><X size={15} />{busy ? "Saving…" : "Decline"}</button><button type="button" className="tr-accept" onClick={() => handleAction(request, "accept")} disabled={busy}><Check size={15} />{busy ? "Saving…" : "Accept request"}</button></div></footer> : <footer className="tr-history-footer"><span>Decision recorded</span><time>{dateLabel(request.updatedAt || request.createdAt)}</time></footer>}
          </article>;
        })}</div>}
      {view === "pending" && requestsError && pendingRequests.length > 0 && <p className="tr-inline-error" role="alert">Refresh failed: {requestsError}</p>}
      {view === "history" && historyError && requestHistory.length > 0 && <p className="tr-inline-error" role="alert">History refresh failed: {historyError}</p>}
    </section>
  </main>;
}
