import { useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { CalendarDays, Check, Clock3, GraduationCap, MessageSquareText, Send, X } from "lucide-react";
import { fetchStudentProject } from "../../store/slices/studentSlice";
import { fetchStudentMeetings, requestStudentMeeting, respondToTeacherMeeting } from "../../store/slices/meetingSlice";
import "./MeetingsPage.css";

const dateLabel = (value) => value ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value)) : "Time unavailable";
const statusLabel = { pending: "Awaiting response", accepted: "Confirmed", rejected: "Declined" };

export default function StudentMeetingsPage() {
  const dispatch = useDispatch();
  const { project: latestProject, projects = [] } = useSelector((state) => state.student || {});
  const { studentMeetings = [], loading, saving, actingId, error } = useSelector((state) => state.meeting || {});
  const [requestedAt, setRequestedAt] = useState("");
  const [message, setMessage] = useState("");
  const [projectId, setProjectId] = useState("");
  const [formError, setFormError] = useState("");
  useEffect(() => { dispatch(fetchStudentProject()); dispatch(fetchStudentMeetings()); }, [dispatch]);

  const submit = async (event) => {
    event.preventDefault(); setFormError("");
    const date = new Date(requestedAt);
    if (!requestedAt || Number.isNaN(date.getTime()) || date <= new Date()) { setFormError("Choose a time in the future."); return; }
    try { await dispatch(requestStudentMeeting({ requestedAt: date.toISOString(), message: message.trim(), projectId: project?._id })).unwrap(); setRequestedAt(""); setMessage(""); }
    catch (failure) { setFormError(typeof failure === "string" ? failure : "Your request could not be sent."); }
  };
  const incoming = studentMeetings.filter((meeting) => meeting.direction === "teacher_to_student");
  const outgoing = studentMeetings.filter((meeting) => meeting.direction !== "teacher_to_student");
  const project = projects.find((item) => item._id === projectId) || projects.find((item) => item.supervisor) || latestProject;
  const respond = (meetingId, action) => dispatch(respondToTeacherMeeting({ meetingId, action }));

  return <main className="student-meetings"><div className="student-meetings__inner">
    <header className="student-meetings__masthead"><span><CalendarDays size={15} /> STUDENT FIELDNOTES <i /> MEETINGS</span><small>YOUR WORKSPACE / 06</small></header>
    <section className="student-meetings__intro"><span>MAKE SPACE TO TALK</span><h1>Meet with your<br /><em>supervisor.</em></h1><p>Request a project conversation or respond to a meeting invitation from your supervisor.</p></section>
    {error && <p className="student-meetings__error" role="alert">{error}</p>}
    <div className="student-meetings__grid">
      <section className="student-meetings__card"><header><span><GraduationCap size={17} /></span><div><small>MEETING REQUEST</small><h2>{project?.supervisor?.name ? `With ${project.supervisor.name}` : "Choose a supervisor first"}</h2></div></header>{project?.supervisor ? <form onSubmit={submit}>{projects.length > 1 && <label>Project<select value={project._id} onChange={(event) => setProjectId(event.target.value)}>{projects.map((item) => <option key={item._id} value={item._id}>{item.title} · {item.supervisor?.name || "No supervisor"}</option>)}</select></label>}<label>Suggested date and time<input type="datetime-local" required value={requestedAt} onChange={(event) => setRequestedAt(event.target.value)} /></label><label>What would you like to discuss?<textarea rows={4} maxLength={500} value={message} onChange={(event) => setMessage(event.target.value)} placeholder="Share a short note to help your supervisor prepare." /></label>{(formError || error) && <p className="student-meetings__error" role="alert">{formError || error}</p>}<button type="submit" disabled={saving}>{saving ? "Sending…" : <><Send size={14} /> Request a meeting</>}</button></form> : <p className="student-meetings__notice">A current project with an assigned supervisor is needed before you can request a meeting.</p>}</section>
      <section className="student-meetings__card student-meetings__history"><header><span><GraduationCap size={17} /></span><div><small>FROM YOUR SUPERVISOR</small><h2>Meeting invitations</h2></div></header>{incoming.length ? <ul>{incoming.map((meeting) => <li key={meeting._id}><div><strong>{dateLabel(meeting.startAt || meeting.requestedAt)}{meeting.endAt ? ` – ${dateLabel(meeting.endAt)}` : ""}</strong><small>{meeting.supervisor?.name || "Supervisor"} · {meeting.project?.title || "Project"}</small>{meeting.location && <p>Location: {meeting.location}</p>}{meeting.message && <p>{meeting.message}</p>}{meeting.responseMessage && <p className="student-meetings__response">{meeting.responseMessage}</p>}</div>{meeting.status === "pending" ? <div className="teacher-meetings__actions"><button type="button" onClick={() => respond(meeting._id, "accepted")} disabled={actingId === meeting._id}><Check size={14} /> Accept</button><button type="button" onClick={() => respond(meeting._id, "rejected")} disabled={actingId === meeting._id}><X size={14} /> Decline</button></div> : <span className={`student-meetings__status student-meetings__status--${meeting.status}`}>{statusLabel[meeting.status]}</span>}</li>)}</ul> : <p className="student-meetings__notice">{loading ? "Loading invitations…" : "Teacher invitations will appear here with their proposed date and time range."}</p>}</section>
      <section className="student-meetings__card student-meetings__history"><header><span><Clock3 size={17} /></span><div><small>YOUR REQUESTS</small><h2>Meeting history</h2></div></header>{loading && !outgoing.length ? <p className="student-meetings__notice">Loading your meeting requests…</p> : outgoing.length ? <ul>{outgoing.map((meeting) => <li key={meeting._id}><div><strong>{dateLabel(meeting.startAt || meeting.requestedAt)}{meeting.endAt ? ` – ${dateLabel(meeting.endAt)}` : ""}</strong><small>{meeting.supervisor?.name || "Supervisor"} · {meeting.project?.title || "Project"}</small>{meeting.message && <p>{meeting.message}</p>}{meeting.responseMessage && <p className="student-meetings__response">{meeting.responseMessage}</p>}</div><span className={`student-meetings__status student-meetings__status--${meeting.status}`}>{statusLabel[meeting.status] || meeting.status}</span></li>)}</ul> : <p className="student-meetings__notice"><MessageSquareText size={17} /> Your meeting requests will appear here.</p>}</section>
    </div><footer className="student-meetings__footer"><span>PROJECT HUB <i /> STUDENT FIELDNOTES</span><span>GOOD CONVERSATIONS MOVE PROJECTS FORWARD</span></footer>
  </div></main>;
}
