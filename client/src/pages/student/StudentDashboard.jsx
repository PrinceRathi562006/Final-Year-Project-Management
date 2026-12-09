import { useEffect } from "react";
import { Link } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  Check,
  Clock3,
  FileText,
  GraduationCap,
  Lightbulb,
  MessageSquareText,
  RotateCcw,
  Sparkles,
  Upload,
} from "lucide-react";
import { fetchStudentDashboardStats } from "../../store/slices/studentSlice";
import ProjectCountdown from "../../components/ProjectCountdown";
import "./StudentDashboard.css";

const statusDetails = {
  pending: { label: "Under review", icon: Clock3, tone: "pending" },
  approved: { label: "Approved", icon: Check, tone: "approved" },
  rejected: { label: "Changes requested", icon: RotateCcw, tone: "rejected" },
  completed: { label: "Completed", icon: Check, tone: "completed" },
};

function formatDate(dateValue) {
  if (!dateValue) return "Not set";
  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) return "Not set";
  return new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" }).format(date);
}

function getFirstName(name) {
  return name?.trim().split(/\s+/)[0] || "there";
}

export default function StudentDashboard() {
  const dispatch = useDispatch();
  const { authUser } = useSelector((state) => state.auth || {});
  const { project, projects = [], dashboardStats, isLoadingProject, projectError } = useSelector((state) => state.student || {});

  useEffect(() => {
    dispatch(fetchStudentDashboardStats());
  }, [dispatch]);

  const status = project ? (statusDetails[project.status] || statusDetails.pending) : null;
  const StatusIcon = status?.icon;
  const files = project?.files || [];
  const feedback = project?.feedback || [];
  const latestFeedback = [...feedback].sort((a, b) => {
    const aDate = new Date(a.createdAt || 0).getTime();
    const bDate = new Date(b.createdAt || 0).getTime();
    return bDate - aDate || feedback.indexOf(b) - feedback.indexOf(a);
  })[0];
  const needsProposal = !project || project.status === "rejected";
  const isCompleted = project?.status === "completed";
  const proposalDone = Boolean(project && project.status !== "rejected");
  const proposalActive = !project || project.status === "pending" || project.status === "rejected";
  const supervisorDone = Boolean(project?.supervisor);
  const midtermActive = project?.status === "approved" && !isCompleted;
  const milestones = [
    { label: "Proposal", detail: project?.status === "rejected" ? "Changes requested" : project ? "Submitted for review" : "Start with your proposal", done: proposalDone, current: proposalActive, to: "/student/submit-proposal", icon: Lightbulb },
    { label: "Supervisor", detail: project?.supervisor?.name || (project ? "Supervisor assignment" : "After proposal review"), done: supervisorDone, current: proposalDone && !supervisorDone, to: "/student/supervisor", icon: GraduationCap },
    { label: "Midterm", detail: midtermActive ? "Project in progress" : isCompleted ? "Checkpoint complete" : "After approval", done: isCompleted, current: midtermActive, to: "/student/feedback", icon: MessageSquareText },
    { label: "Final", detail: isCompleted ? "Project completed" : "Final review and submission", done: isCompleted, current: isCompleted, to: "/student/upload-files", icon: Check },
  ];
  const nextStep = milestones.find((step) => !step.done) || milestones[milestones.length - 1];
  const NextStepIcon = nextStep.icon;

  return (
    <main className="student-home">
      <div className="student-home__ambient" aria-hidden="true"><i /><i /><span /></div>
      <div className="student-home__inner">
        <header className="student-home__masthead">
          <span><BookOpen size={15} /> STUDENT FIELDNOTES <i /> PROJECT DESK</span>
          <small>YOUR WORKSPACE / 01</small>
        </header>

        <section className="student-home__hero">
          <div className="student-home__hero-copy">
            <span className="student-home__kicker"><Sparkles size={13} /> A SPACE FOR WHAT YOU’RE BUILDING</span>
            <h1>Welcome back,<br /><em>{getFirstName(authUser?.name)}.</em></h1>
            <p>Your project starts with a question. Keep track of your idea, the people guiding it, and the work taking shape.</p>
          </div>
          <div className="student-home__hero-mark" aria-hidden="true"><BookOpen size={32} /><span>IDEAS<br />IN PROGRESS</span><i /></div>
        </section>

        <section className="student-next-step" aria-label="Recommended next step"><span className="student-next-step__icon"><NextStepIcon size={19} /></span><div><small>YOUR NEXT STEP</small><strong>{nextStep.label}: {nextStep.detail}</strong><p>{project?.status === "rejected" ? "Your supervisor's review notes are available with your proposal." : !project ? "Start by sharing a clear project idea for review." : !supervisorDone ? "A supervisor will help guide your project after proposal review." : "Keep your project moving with one small, focused action."}</p></div><Link to={nextStep.to}>Continue <ArrowRight size={15} /></Link></section>

        <section className="student-home__metrics" aria-label="Project summary">
          <article className="student-home__metric"><span className="student-home__metric-icon"><FileText size={17} /></span><span><small>PROJECT STATUS</small><strong>{isLoadingProject && !project ? "Loading" : status?.label || "No proposal"}</strong></span></article>
          <article className="student-home__metric"><span className="student-home__metric-icon"><Upload size={17} /></span><span><small>SHARED MATERIAL</small><strong>{files.length} {files.length === 1 ? "file" : "files"}</strong></span></article>
          <article className="student-home__metric"><span className="student-home__metric-icon"><MessageSquareText size={17} /></span><span><small>FEEDBACK NOTES</small><strong>{feedback.length} {feedback.length === 1 ? "note" : "notes"}</strong></span></article>
        </section>

        {projectError && <div className="student-home__error" role="alert"><span>{projectError}</span><button type="button" onClick={() => dispatch(fetchStudentDashboardStats())} disabled={isLoadingProject}>{isLoadingProject ? "Retrying..." : "Retry"}</button></div>}

        <div className="student-home__grid">
          <section className="student-home__project-panel" aria-labelledby="student-project-title">
            <div className="student-home__panel-head"><div><span className="student-home__eyebrow">PROJECT REGISTER</span><h2 id="student-project-title">Your current work</h2></div><span className="student-home__folio">01 / PROJECT</span></div>
            {isLoadingProject && !project ? (
              <div className="student-home__state" role="status"><span className="student-home__spinner" /> Checking your project register…</div>
            ) : project ? (
              <article className="student-home__project-card">
                <div className="student-home__project-top"><span className="student-home__project-index">PROJECT / 01</span><span className={`student-home__status student-home__status--${status.tone}`}><StatusIcon size={13} />{status.label}</span></div>
                <h3>{project.title}</h3>
                <p className="student-home__project-description">{project.description || "No project description has been added."}</p>
                {project.status === "rejected" && project.remarks && <div className="student-home__review-remarks"><RotateCcw size={15} /><span><small>REVIEW REMARKS</small><p>{project.remarks}</p></span></div>}
                <div className="student-home__project-meta"><span><CalendarDays size={14} /> Due {formatDate(project.deadline)}</span><ProjectCountdown deadline={project.deadline} /><span><GraduationCap size={14} /> {project.supervisor?.name || "No guide assigned"}</span></div>
                {latestFeedback && <div className="student-home__feedback"><MessageSquareText size={15} /><span><small>LATEST FEEDBACK</small><strong>{latestFeedback.title}</strong><p>{latestFeedback.message}</p></span></div>}
                <div className="student-home__project-actions"><Link className="student-home__text-link" to={project.status === "rejected" ? "/student/submit-proposal" : `/student/feedback?projectId=${project._id}`}>{project.status === "rejected" ? "Revise your proposal" : "View project feedback"}<ArrowUpRight size={14} /></Link>{project.status !== "rejected" && <Link className="student-home__text-link" to={`/student/upload-files?projectId=${project._id}`}>Open project files<ArrowUpRight size={14} /></Link>}</div>
              </article>
            ) : (
              <div className="student-home__empty-project"><span><Lightbulb size={20} /></span><h3>Your idea can start here.</h3><p>Write a short proposal to give your project a starting point. You can refine it as your work develops.</p><Link to="/student/submit-proposal">Create a proposal <ArrowRight size={15} /></Link></div>
            )}
          </section>

          <aside className="student-home__steps-panel" aria-labelledby="student-steps-title">
            <div className="student-home__panel-head"><div><span className="student-home__eyebrow">PROJECT MILESTONES</span><h2 id="student-steps-title">Progress timeline</h2></div><span className="student-home__path-count">{milestones.filter((step) => step.done).length}/{milestones.length}</span></div>
            <div className="student-home__steps">{milestones.map((step, index) => {
              const StepIcon = step.icon;
              return <Link className={`student-home__step${step.done ? " is-done" : ""}${step.current ? " is-current" : ""}`} to={step.to} key={step.label}><span className="student-home__step-number">{step.done ? <Check size={14} /> : `0${index + 1}`}</span><span className="student-home__step-icon"><StepIcon size={16} /></span><span className="student-home__step-copy"><strong>{step.label}</strong><small>{step.detail}</small></span><ArrowUpRight className="student-home__step-arrow" size={15} /></Link>;
            })}</div>
            <div className="student-home__step-note"><Clock3 size={14} /><span>Take the next step when you’re ready. Your workspace keeps everything together.</span></div>
          </aside>
        </div>

        {projects.length > 1 && <section className="student-home__more-projects" aria-label="Other project proposals"><div className="student-home__panel-head"><div><span className="student-home__eyebrow">ALL ACTIVE WORK</span><h2>Your other projects</h2></div><span className="student-home__folio">{projects.length} / PROJECTS</span></div><div className="student-home__more-projects-grid">{projects.filter((item) => item._id !== project?._id).map((item) => { const itemStatus = statusDetails[item.status] || statusDetails.pending; return <article key={item._id}><div><span className="student-home__project-index">PROJECT PROPOSAL</span><span className={`student-home__status student-home__status--${itemStatus.tone}`}>{itemStatus.label}</span></div><h3>{item.title}</h3><ProjectCountdown deadline={item.deadline} /><p>{item.description}</p><small><GraduationCap size={13} /> {item.supervisor?.name || "Supervisor"}</small><div><Link to={`/student/upload-files?projectId=${item._id}`}>Project files <ArrowUpRight size={13} /></Link><Link to={`/student/feedback?projectId=${item._id}`}>Feedback <ArrowUpRight size={13} /></Link></div></article>; })}</div></section>}

        <section className="student-home__shortcuts" aria-label="Student workspace shortcuts">
          <div><span className="student-home__eyebrow">YOUR DESK, YOUR PACE</span><h2>Pick up where you left off</h2></div>
          <div className="student-home__shortcut-links">
            <Link to={needsProposal ? "/student/submit-proposal" : "/student/upload-files"}><span>{needsProposal ? <Lightbulb size={17} /> : <Upload size={17} />}</span>{needsProposal ? "Proposal" : "Upload files"}<ArrowRight size={14} /></Link>
            <Link to="/student/supervisor"><span><GraduationCap size={17} /></span>Faculty directory<ArrowRight size={14} /></Link>
            <Link to="/student/notifications"><span><MessageSquareText size={17} /></span>Notifications<ArrowRight size={14} /></Link>
          </div>
        </section>

        {(dashboardStats?.upcomingDeadlines?.length > 0 || dashboardStats?.topNotifications?.length > 0) && <section className="student-home__updates" aria-label="Upcoming deadlines and recent updates">
          {dashboardStats?.upcomingDeadlines?.length > 0 && <div><span className="student-home__eyebrow">COMING UP</span><h2>Next deadlines</h2><ul>{dashboardStats.upcomingDeadlines.map((deadline) => <li key={deadline._id}><CalendarDays size={14} /><span><strong>{deadline.title}</strong><small>{formatDate(deadline.deadline)}</small></span></li>)}</ul></div>}
          {dashboardStats?.topNotifications?.length > 0 && <div><span className="student-home__eyebrow">FROM YOUR WORKSPACE</span><h2>Recent updates</h2><ul>{dashboardStats.topNotifications.map((notification) => <li key={notification._id}><MessageSquareText size={14} /><span><strong>{notification.message}</strong><small>{formatDate(notification.createdAt)}</small></span></li>)}</ul><Link to="/student/notifications">See all notifications <ArrowUpRight size={13} /></Link></div>}
        </section>}

        <footer className="student-home__footer"><span>PROJECT HUB <i /> STUDENT FIELDNOTES</span><span>SMALL STEPS MAKE STRONG PROJECTS <ArrowUpRight size={13} /></span></footer>
      </div>
    </main>
  );
}
