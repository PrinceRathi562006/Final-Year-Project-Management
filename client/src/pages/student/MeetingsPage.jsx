import { useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { CalendarDays, Clock3, GraduationCap, MessageSquareText, Send } from "lucide-react";
import { fetchStudentProject } from "../../store/slices/studentSlice";
import { fetchStudentMeetings, requestStudentMeeting } from "../../store/slices/meetingSlice";
import "./MeetingsPage.css";

const dateLabel = (value) => value ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value)) : "Time unavailable";
const statusLabel = { pending: "Awaiting response", accepted: "Confirmed", rejected: "Declined" };

export default function StudentMeetingsPage() {
  const dispatch = useDispatch();
  const project = useSelector((state) => state.student?.project);
  const { studentMeetings = [], loading, saving, error } = useSelector((state) => state.meeting || {});
  const [requestedAt, setRequestedAt] = useState("");
  const [message, setMessage] = useState("");
  const [formError, setFormError] = useState("");
  useEffect(() => { dispatch(fetchStudentProject()); dispatch(fetchStudentMeetings()); }, [dispatch]);

  const submit = async (event) => {
    event.preventDefault(); setFormError("");
    const date = new Date(requestedAt);
    if (!requestedAt || Number.isNaN(date.getTime()) || date <= new Date()) { setFormError("Choose a time in the future."); return; }
    try { await dispatch(requestStudentMeeting({ requestedAt: date.toISOString(), message: message.trim() })).unwrap(); setRequestedAt(""); setMessage(""); }
    catch (failure) { setFormError(typeof failure === "string" ? failure : "Your request could not be sent."); }
  };

  return <main className="student-meetings"><div className="student-meetings__inner"><header className="student-meetings__masthead"><span><CalendarDays size={15} /> STUDENT FIELDNOTES <i /> MEETINGS</span><small>YOUR WORKSPACE / 06</small></header><section className="student-meetings__intro"><span>MAKE SPACE TO TALK</span><h1>Meet with your<br /><em>supervisor.</em></h1><p>Suggest a time for a project conversation. Your supervisor can confirm or decline the request.</p></section>
    <div className="student-meetings__grid"><section className="student-meetings__card"><header><span><GraduationCap size={17} /></span><div><small>MEETING REQUEST</small><h2>{project?.supervisor?.name ? `With ${project.supervisor.name}` : "Choose a supervisor first"}</h2></div></header>{project?.supervisor ? <form onSubmit={submit}><label>Suggested date and time<input type="datetime-local" required value={requestedAt} onChange={(event) => setRequestedAt(event.target.value)} /></label><label>What would you like to discuss?<textarea rows={4} maxLength={500} value={message} onChange={(event) => setMessage(event.target.value)} placeholder="Share a short note to help your supervisor prepare." /></label>{(formError || error) && <p className="student-meetings__error" role="alert">{formError || error}</p>}<button type="submit" disabled={saving}>{saving ? "Sending…" : <><Send size={14} /> Request a meeting</>}</button></form> : <p className="student-meetings__notice">A current project with an assigned supervisor is needed before you can request a meeting.</p>}</section>
      <section className="student-meetings__card student-meetings__history"><header><span><Clock3 size={17} /></span><div><small>YOUR REQUESTS</small><h2>Meeting history</h2></div></header>{loading && !studentMeetings.length ? <p className="student-meetings__notice">Loading your meeting requests…</p> : studentMeetings.length ? <ul>{studentMeetings.map((meeting) => <li key={meeting._id}><div><strong>{dateLabel(meeting.requestedAt)}</strong><small>{meeting.supervisor?.name || "Supervisor"} · {meeting.project?.title || "Project"}</small>{meeting.message && <p>{meeting.message}</p>}{meeting.responseMessage && <p className="student-meetings__response">{meeting.responseMessage}</p>}</div><span className={`student-meetings__status student-meetings__status--${meeting.status}`}>{statusLabel[meeting.status] || meeting.status}</span></li>)}</ul> : <p className="student-meetings__notice"><MessageSquareText size={17} /> Your meeting requests will appear here.</p>}</section></div><footer className="student-meetings__footer"><span>PROJECT HUB <i /> STUDENT FIELDNOTES</span><span>GOOD CONVERSATIONS MOVE PROJECTS FORWARD</span></footer></div></main>;
}
