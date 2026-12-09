import { useEffect } from "react";
import { Link } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { ArrowRight, ArrowUpRight, BookOpen, CalendarDays, CheckCircle2, Clock3, FileText, GraduationCap, MessageSquareText, RefreshCw, Sparkles, UsersRound, BriefcaseBusiness } from "lucide-react";
import { fetchTeacherDashboard } from "../../store/slices/teacherSlice";
import ProjectCountdown from "../../components/ProjectCountdown";
import "./TeacherDashboard.css";

const firstName = (name) => name?.trim().split(/\s+/)[0] || "there";
const initials = (name = "Student") => name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
const formatDate = (value) => {
  if (!value || Number.isNaN(new Date(value).getTime())) return "Not set";
  return new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" }).format(new Date(value));
};
const statusLabels = { pending: "Under review", approved: "In progress", rejected: "Changes requested", completed: "Completed" };

export default function TeacherDashboard() {
  const dispatch = useDispatch();
  const { authUser } = useSelector((state) => state.auth || {});
  const teacherState = useSelector((state) => state.teacher || {});
  const dashboardStats = teacherState.dashboardStats || {};
  const dashboardStudents = teacherState.dashboardStudents || [];
  const dashboardProjects = teacherState.dashboardProjects || [];
  const upcomingDeadlines = teacherState.upcomingDeadlines || [];
  const { dashboardLoading, dashboardError } = teacherState;

  useEffect(() => { dispatch(fetchTeacherDashboard()); }, [dispatch]);

  const stats = [
    { label: "STUDENTS GUIDED", value: `${dashboardStats.assignedStudents || 0}${dashboardStats.studentCapacity ? ` / ${dashboardStats.studentCapacity}` : ""}`, icon: UsersRound, note: "Current supervision load" },
    { label: "PENDING REVIEWS", value: dashboardStats.pendingReviews || 0, icon: Clock3, note: "Proposals to review", to: "/teacher/students" },
    { label: "MEETINGS TO REVIEW", value: dashboardStats.pendingMeetings || 0, icon: CalendarDays, note: "Student requests", to: "/teacher/meetings" },
    { label: "SHARED FILES", value: dashboardStats.sharedFiles || 0, icon: FileText, note: "Student materials" },
  ];
  const nextDeadline = [...upcomingDeadlines].sort((a, b) => new Date(a.deadline) - new Date(b.deadline))[0];
  const recommendedLink = dashboardStats.pendingRequests ? "/teacher/requests" : dashboardStats.pendingMeetings ? "/teacher/meetings" : dashboardStats.pendingReviews ? "/teacher/students" : nextDeadline ? "/teacher/students" : "/teacher/workspace";
  const recommendation = dashboardStats.pendingRequests ? `${dashboardStats.pendingRequests} student ${dashboardStats.pendingRequests === 1 ? "request is" : "requests are"} waiting for your response.` : dashboardStats.pendingMeetings ? `${dashboardStats.pendingMeetings} meeting ${dashboardStats.pendingMeetings === 1 ? "request needs" : "requests need"} a response.` : dashboardStats.pendingReviews ? `${dashboardStats.pendingReviews} proposal ${dashboardStats.pendingReviews === 1 ? "is" : "are"} waiting for your review.` : nextDeadline ? `${nextDeadline.title} is coming up for ${nextDeadline.student?.name || "a student"}.` : "Check in on project progress or plan the next milestone with your students.";

  return <main className="teacher-home">
    <div className="teacher-home__ambient" aria-hidden="true"><i /><i /><span /></div>
    <div className="teacher-home__inner">
      <header className="teacher-home__masthead"><span><BookOpen size={15} /> FACULTY FIELDNOTES <i /> PROJECT DESK</span><small>YOUR WORKSPACE / 01</small></header>

      <section className="teacher-home__hero">
        <div><span className="teacher-home__kicker"><Sparkles size={13} /> YOUR STUDENTS, IDEAS &amp; MILESTONES</span><h1>Good morning,<br /><em>{firstName(authUser?.name)}.</em></h1><p>A clear view of the people you guide and the work moving forward across their projects.</p></div>
        <div className="teacher-home__seal" aria-hidden="true"><GraduationCap size={29} /><span>FACULTY<br />PROJECT DESK</span><i /></div>
      </section>

      <section className="teacher-next-step" aria-label="Recommended next step"><span className="teacher-next-step__number">NEXT</span><div><small>YOUR NEXT STEP</small><strong>{recommendation}</strong><p>Keep reviews, meetings, and project progress moving from one place.</p></div><Link to={recommendedLink}>Open workspace <ArrowRight size={15} /></Link></section>

      <section className="teacher-home__metrics" aria-label="Faculty overview">{stats.map((item) => {
        const Icon = item.icon;
        const content = <><span className="teacher-home__metric-icon"><Icon size={17} /></span><span><small>{item.label}</small><strong>{dashboardLoading ? "—" : item.value}</strong><em>{item.note}</em></span></>;
        return item.to ? <Link className="teacher-home__metric" to={item.to} key={item.label}>{content}<ArrowUpRight className="teacher-home__metric-arrow" size={14} /></Link> : <article className="teacher-home__metric" key={item.label}>{content}</article>;
      })}</section>

      {dashboardError && <div className="teacher-home__error" role="alert"><span>{dashboardError}</span><button type="button" onClick={() => dispatch(fetchTeacherDashboard())} disabled={dashboardLoading}><RefreshCw size={14} /> Retry</button></div>}

      <div className="teacher-home__grid">
        <section className="teacher-home__panel" aria-labelledby="teacher-students-title"><header className="teacher-home__panel-head"><div><span>YOUR PROJECT TEAM</span><h2 id="teacher-students-title">Students you guide</h2></div><span className="teacher-home__folio">{dashboardStats.assignedStudents || 0} TOTAL</span></header>
          {dashboardLoading && !dashboardStudents.length ? <div className="teacher-home__state" role="status"><span className="teacher-home__spinner" />Loading your roster…</div> : dashboardStudents.length ? <ul className="teacher-home__roster">{dashboardStudents.map((student) => <li key={student._id}><span className="teacher-home__avatar">{initials(student.name)}</span><span className="teacher-home__student-copy"><strong>{student.name}</strong><small>{student.department || "Department not listed"}</small></span>{student.email && <a href={`mailto:${student.email}`} aria-label={`Email ${student.name}`}>{student.email}</a>}</li>)}</ul> : <div className="teacher-home__empty"><UsersRound size={20} /><strong>Your roster is ready to grow.</strong><p>Accepted supervision requests and admin assignments will appear here.</p><Link to="/teacher/requests">Review pending requests <ArrowRight size={14} /></Link></div>}
          {dashboardStats.assignedStudents > dashboardStudents.length && <Link className="teacher-home__panel-link" to="/teacher/students">View all students <ArrowUpRight size={14} /></Link>}
        </section>

        <section className="teacher-home__panel" aria-labelledby="teacher-requests-title"><header className="teacher-home__panel-head"><div><span>NEW INTRODUCTIONS</span><h2 id="teacher-requests-title">Request inbox</h2></div><span className="teacher-home__request-count">{dashboardStats.pendingRequests || 0}</span></header>
          <div className="teacher-home__request-copy"><span className="teacher-home__request-icon"><MessageSquareText size={18} /></span><p>{dashboardStats.pendingRequests ? `You have ${dashboardStats.pendingRequests} student ${dashboardStats.pendingRequests === 1 ? "introduction" : "introductions"} waiting for your response.` : "Your inbox is clear. New student introductions will show up here."}</p></div>
          <Link className="teacher-home__primary-link" to="/teacher/requests">Open request inbox <ArrowRight size={15} /></Link>
          <div className="teacher-home__capacity"><span><CheckCircle2 size={15} /> Supervision capacity</span><strong>{dashboardStats.assignedStudents || 0} / {dashboardStats.studentCapacity || 0}</strong></div>
        </section>
      </div>

      <section className="teacher-home__work" aria-label="Project activity and deadlines"><div className="teacher-home__work-panel"><header className="teacher-home__panel-head"><div><span>RECENTLY MOVING</span><h2>Project activity</h2></div><Link to="/teacher/students">Student roster <ArrowUpRight size={13} /></Link></header>
          {dashboardProjects.length ? <ul className="teacher-home__projects">{dashboardProjects.slice(0, 4).map((project) => <li key={project._id}><span className="teacher-home__project-icon"><BookOpen size={15} /></span><span className="teacher-home__project-copy"><strong>{project.title}</strong><small>{project.student?.name || "Student"} · {project.files?.length || 0} {(project.files?.length || 0) === 1 ? "file" : "files"}</small><ProjectCountdown deadline={project.deadline} /></span><span className={`teacher-home__status teacher-home__status--${project.status || "pending"}`}>{statusLabels[project.status] || "Under review"}</span></li>)}</ul> : <div className="teacher-home__compact-empty">Projects from your assigned students will appear here.</div>}
        </div>
        <div className="teacher-home__work-panel"><header className="teacher-home__panel-head"><div><span>KEEP AN EYE ON</span><h2>Upcoming deadlines</h2></div><CalendarDays size={17} /></header>
          {upcomingDeadlines.length ? <ul className="teacher-home__deadlines">{upcomingDeadlines.map((project) => <li key={project._id}><span><small>{project.student?.name || "Student"}</small><strong>{project.title}</strong><ProjectCountdown deadline={project.deadline} /></span><time dateTime={project.deadline}><CalendarDays size={13} />{formatDate(project.deadline)}</time></li>)}</ul> : <div className="teacher-home__compact-empty">No upcoming project deadlines have been set.</div>}
        </div></section>

      <section className="teacher-home__shortcuts" aria-label="Faculty workspace shortcuts"><div><span>YOUR FACULTY DESK</span><h2>Pick up where you left off</h2></div><div><Link to="/teacher/requests"><span><Clock3 size={16} /></span>Pending requests<ArrowRight size={14} /></Link><Link to="/teacher/students"><span><UsersRound size={16} /></span>Assigned students<ArrowRight size={14} /></Link><Link to="/teacher/workspace"><span><BriefcaseBusiness size={16} /></span>Project workspace<ArrowRight size={14} /></Link><Link to="/teacher/files"><span><FileText size={16} /></span>Project files<ArrowRight size={14} /></Link></div></section>

      <footer className="teacher-home__footer"><span>PROJECT HUB <i /> FACULTY FIELDNOTES</span><span>GUIDANCE GIVES GOOD IDEAS ROOM TO GROW <ArrowUpRight size={13} /></span></footer>
    </div>
  </main>;
}
