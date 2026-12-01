import { useEffect, useMemo, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { CalendarDays, Check, Clock3, GraduationCap, MessageSquareText, Send, X } from "lucide-react";
import { fetchAssignedStudents } from "../../store/slices/teacherSlice";
import { createTeacherMeetingRequest, fetchTeacherMeetings, respondToMeeting } from "../../store/slices/meetingSlice";
import "../student/MeetingsPage.css";

const dateLabel = (value) => value ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value)) : "Time unavailable";
const statusLabel = { pending: "Awaiting student", accepted: "Confirmed", rejected: "Declined" };

export default function TeacherMeetingsPage() {
  const dispatch = useDispatch();
  const { teacherMeetings = [], loading, saving, actingId, error } = useSelector((state) => state.meeting || {});
  const { rosterStudents = [] } = useSelector((state) => state.teacher || {});
  const [startAt, setStartAt] = useState("");
  const [endAt, setEndAt] = useState("");
  const [message, setMessage] = useState("");
  const [location, setLocation] = useState("");
  const [selection, setSelection] = useState("");
  const [formError, setFormError] = useState("");
  useEffect(() => { dispatch(fetchTeacherMeetings()); dispatch(fetchAssignedStudents()); }, [dispatch]);
  const options = useMemo(() => rosterStudents.filter((student) => student.project).map((student) => ({
    key: `${student._id}:${student.project._id}`,
    studentId: student._id,
    projectId: student.project._id,
    label: `${student.name} · ${student.rollNo || "No roll number"} · ${student.project.title}`,
  })), [rosterStudents]);
  const incoming = teacherMeetings.filter((meeting) => meeting.direction !== "teacher_to_student");
  const outgoing = teacherMeetings.filter((meeting) => meeting.direction === "teacher_to_student");
  const pending = incoming.filter((meeting) => meeting.status === "pending");

  const submit = async (event) => {
    event.preventDefault(); setFormError("");
    const selected = options.find((option) => option.key === selection);
    const start = new Date(startAt);
    const end = new Date(endAt);
    if (!selected) { setFormError("Choose an assigned student and project."); return; }
    if (!startAt || !endAt || Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start <= new Date() || end <= start) { setFormError("Choose a future date and a valid start and end time."); return; }
    try {
      await dispatch(createTeacherMeetingRequest({ studentId: selected.studentId, projectId: selected.projectId, startAt: start.toISOString(), endAt: end.toISOString(), location: location.trim(), message: message.trim() })).unwrap();
      setStartAt(""); setEndAt(""); setMessage(""); setLocation(""); setSelection("");
    } catch (failure) { setFormError(typeof failure === "string" ? failure : "The invitation could not be sent."); }
  };
  const respond = (meetingId, action) => dispatch(respondToMeeting({ meetingId, action }));

  return <main className="student-meetings teacher-meetings"><div className="student-meetings__inner">
    <header className="student-meetings__masthead"><span><CalendarDays size={15} /> FACULTY FIELDNOTES <i /> MEETINGS</span><small>YOUR WORKSPACE / MEETINGS</small></header>
    <section className="student-meetings__intro"><span>PROJECT CONVERSATIONS</span><h1>Make time<br /><em>to meet.</em></h1><p>Invite a student to a meeting with a proposed date and time range, or respond to meeting requests from your students.</p></section>
    {error && <p className="student-meetings__error" role="alert">{error}</p>}
    <section className="student-meetings__card teacher-meetings__compose"><header><span><GraduationCap size={17} /></span><div><small>NEW INVITATION</small><h2>Schedule a student meeting</h2></div></header><form onSubmit={submit}><label>Student and project<select required value={selection} onChange={(event) => setSelection(event.target.value)}><option value="">Choose an assigned student and project</option>{options.map((option) => <option key={option.key} value={option.key}>{option.label}</option>)}</select></label><div className="teacher-meetings__time-range"><label>Meeting starts<input required type="datetime-local" value={startAt} onChange={(event) => setStartAt(event.target.value)} /></label><label>Meeting ends<input required type="datetime-local" value={endAt} onChange={(event) => setEndAt(event.target.value)} /></label></div><label>Location or meeting link<input maxLength={300} value={location} onChange={(event) => setLocation(event.target.value)} placeholder="Room 204 or https://…" /></label><label>Meeting note<textarea rows={3} maxLength={500} value={message} onChange={(event) => setMessage(event.target.value)} placeholder="Add an agenda or details to help the student prepare." /></label>{(formError || error) && <p className="student-meetings__error" role="alert">{formError || error}</p>}<button type="submit" disabled={saving || !options.length}>{saving ? "Sending…" : <><Send size={14} /> Send invitation</>}</button>{!options.length && <p className="student-meetings__notice">Students and projects assigned to you will appear here.</p>}</form></section>
    <section className="student-meetings__card"><header><span><Clock3 size={17} /></span><div><small>NEEDS YOUR RESPONSE</small><h2>Student requests</h2></div><b>{pending.length}</b></header>{loading && !incoming.length ? <p className="student-meetings__notice">Loading requests…</p> : pending.length ? <ul>{pending.map((meeting) => <li key={meeting._id}><div><strong>{dateLabel(meeting.startAt || meeting.requestedAt)}{meeting.endAt ? ` – ${dateLabel(meeting.endAt)}` : ""}</strong><small>{meeting.student?.name || "Student"} · {meeting.student?.rollNo || "No roll number"} · {meeting.project?.title || "Project"}</small>{meeting.location && <p>Location: {meeting.location}</p>}{meeting.message && <p>{meeting.message}</p>}</div><div className="teacher-meetings__actions"><button type="button" onClick={() => respond(meeting._id, "accepted")} disabled={actingId === meeting._id}><Check size={14} /> Accept</button><button type="button" onClick={() => respond(meeting._id, "rejected")} disabled={actingId === meeting._id}><X size={14} /> Decline</button></div></li>)}</ul> : <p className="student-meetings__notice"><MessageSquareText size={17} /> No student meeting requests need a response.</p>}</section>
    <section className="student-meetings__card student-meetings__history"><header><span><Check size={17} /></span><div><small>YOUR INVITATIONS</small><h2>Invitation history</h2></div></header>{outgoing.length ? <ul>{outgoing.map((meeting) => <li key={meeting._id}><div><strong>{dateLabel(meeting.startAt || meeting.requestedAt)}{meeting.endAt ? ` – ${dateLabel(meeting.endAt)}` : ""}</strong><small>{meeting.student?.name || "Student"} · {meeting.project?.title || "Project"}</small>{meeting.message && <p>{meeting.message}</p>}{meeting.responseMessage && <p className="student-meetings__response">{meeting.responseMessage}</p>}</div><span className={`student-meetings__status student-meetings__status--${meeting.status}`}>{statusLabel[meeting.status] || meeting.status}</span></li>)}</ul> : <p className="student-meetings__notice">Meeting invitations you send will appear here.</p>}</section>
    <section className="student-meetings__card student-meetings__history"><header><span><MessageSquareText size={17} /></span><div><small>PAST DECISIONS</small><h2>Request history</h2></div></header>{incoming.filter((meeting) => meeting.status !== "pending").length ? <ul>{incoming.filter((meeting) => meeting.status !== "pending").map((meeting) => <li key={meeting._id}><div><strong>{dateLabel(meeting.startAt || meeting.requestedAt)}</strong><small>{meeting.student?.name || "Student"} · {meeting.project?.title || "Project"}</small>{meeting.message && <p>{meeting.message}</p>}</div><span className={`student-meetings__status student-meetings__status--${meeting.status}`}>{statusLabel[meeting.status] || meeting.status}</span></li>)}</ul> : <p className="student-meetings__notice">Student responses will appear here after you reply.</p>}</section>
    <footer className="student-meetings__footer"><span>PROJECT HUB <i /> FACULTY FIELDNOTES</span><span>MAKE TIME FOR GOOD WORK</span></footer>
  </div></main>;
}
