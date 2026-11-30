import { useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import { CalendarDays, Check, Clock3, MessageSquareText, X } from "lucide-react";
import { fetchTeacherMeetings, respondToMeeting } from "../../store/slices/meetingSlice";
import "../student/MeetingsPage.css";

const dateLabel = (value) => value ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value)) : "Time unavailable";

export default function TeacherMeetingsPage() {
  const dispatch = useDispatch();
  const { teacherMeetings = [], loading, actingId, error } = useSelector((state) => state.meeting || {});
  useEffect(() => { dispatch(fetchTeacherMeetings()); }, [dispatch]);
  const respond = (meetingId, action) => dispatch(respondToMeeting({ meetingId, action }));
  const pending = teacherMeetings.filter((meeting) => meeting.status === "pending");
  const history = teacherMeetings.filter((meeting) => meeting.status !== "pending");

  return <main className="student-meetings teacher-meetings"><div className="student-meetings__inner"><header className="student-meetings__masthead"><span><CalendarDays size={15} /> FACULTY FIELDNOTES <i /> MEETINGS</span><small>YOUR WORKSPACE / MEETINGS</small></header><section className="student-meetings__intro"><span>PROJECT CONVERSATIONS</span><h1>Meeting<br /><em>requests.</em></h1><p>Review suggested times from your assigned students and confirm the conversations you can attend.</p></section>{error && <p className="student-meetings__error" role="alert">{error}</p>}
    <section className="student-meetings__card"><header><span><Clock3 size={17} /></span><div><small>NEEDS YOUR RESPONSE</small><h2>Pending requests</h2></div><b>{pending.length}</b></header>{loading && !teacherMeetings.length ? <p className="student-meetings__notice">Loading requests…</p> : pending.length ? <ul>{pending.map((meeting) => <li key={meeting._id}><div><strong>{dateLabel(meeting.requestedAt)}</strong><small>{meeting.student?.name || "Student"} · {meeting.project?.title || "Project"}</small>{meeting.message && <p>{meeting.message}</p>}</div><div className="teacher-meetings__actions"><button type="button" onClick={() => respond(meeting._id, "accepted")} disabled={actingId === meeting._id}>{actingId === meeting._id ? "Saving…" : <><Check size={14} /> Accept</>}</button><button type="button" onClick={() => respond(meeting._id, "rejected")} disabled={actingId === meeting._id}><X size={14} /> Decline</button></div></li>)}</ul> : <p className="student-meetings__notice"><MessageSquareText size={17} /> No meeting requests need a response.</p>}</section>
      <section className="student-meetings__card student-meetings__history"><header><span><Check size={17} /></span><div><small>PAST DECISIONS</small><h2>Meeting history</h2></div></header>{history.length ? <ul>{history.map((meeting) => <li key={meeting._id}><div><strong>{dateLabel(meeting.requestedAt)}</strong><small>{meeting.student?.name || "Student"} · {meeting.project?.title || "Project"}</small>{meeting.message && <p>{meeting.message}</p>}</div><span className={`student-meetings__status student-meetings__status--${meeting.status}`}>{meeting.status === "accepted" ? "Confirmed" : "Declined"}</span></li>)}</ul> : <p className="student-meetings__notice">Decisions will appear here after you respond.</p>}</section><footer className="student-meetings__footer"><span>PROJECT HUB <i /> FACULTY FIELDNOTES</span><span>MAKE TIME FOR GOOD WORK</span></footer></div></main>;
}
