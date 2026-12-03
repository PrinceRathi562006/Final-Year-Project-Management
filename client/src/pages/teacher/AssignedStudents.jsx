import { useEffect, useMemo, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { BookOpen, CalendarDays, Check, ChevronDown, ChevronUp, CircleHelp, FileText, GraduationCap, Mail, MessageSquareText, RefreshCw, Search, UsersRound, X } from "lucide-react";
import { addTeacherProjectFeedback, fetchAssignedStudents } from "../../store/slices/teacherSlice";
import { updateProjectDeadline, updateProjectStatus } from "../../store/slices/projectSlice";
import "./AssignedStudents.css";
import ProjectCountdown from "../../components/ProjectCountdown";

const statusLabels = { pending: "Under review", approved: "In progress", rejected: "Changes requested", completed: "Completed" };
const initials = (name = "Student") => name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
const formatDate = (value) => {
  if (!value || Number.isNaN(new Date(value).getTime())) return "Not set";
  return new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" }).format(new Date(value));
};
const dateTimeInput = (value) => {
  if (!value || Number.isNaN(new Date(value).getTime())) return "";
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

export default function AssignedStudents() {
  const dispatch = useDispatch();
  const { rosterStudents = [], rosterLoading, rosterError } = useSelector((state) => state.teacher || {});
  const savingProjectStatusId = useSelector((state) => state.project?.updatingId);
  const [query, setQuery] = useState("");
  const [department, setDepartment] = useState("all");
  const [status, setStatus] = useState("all");
  const [expandedStudentId, setExpandedStudentId] = useState(null);
  const [savingDeadlineId, setSavingDeadlineId] = useState(null);
  const [savingFeedbackId, setSavingFeedbackId] = useState(null);
  const [feedbackError, setFeedbackError] = useState("");
  const [reviewRemarks, setReviewRemarks] = useState({});

  useEffect(() => { dispatch(fetchAssignedStudents()); }, [dispatch]);

  const departments = useMemo(() => [...new Set(rosterStudents.map((student) => student.department).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [rosterStudents]);
  const filteredStudents = useMemo(() => {
    const term = query.trim().toLowerCase();
    return rosterStudents.filter((student) => {
      const project = student.project;
      const matchesSearch = !term || [student.name, student.email, student.department, project?.title, project?.description]
        .some((value) => String(value || "").toLowerCase().includes(term));
      const matchesDepartment = department === "all" || student.department === department;
      const matchesStatus = status === "all" || (status === "none" ? !project : project?.status === status);
      return matchesSearch && matchesDepartment && matchesStatus;
    });
  }, [rosterStudents, query, department, status]);

  const assignedStudentCount = new Set(rosterStudents.map((student) => student._id)).size;
  const filteredStudentCount = new Set(filteredStudents.map((student) => student._id)).size;
  const projectCount = rosterStudents.filter((student) => student.project).length;
  const activeCount = rosterStudents.filter((student) => ["pending", "approved"].includes(student.project?.status)).length;
  const clearFilters = () => { setQuery(""); setDepartment("all"); setStatus("all"); };
  const saveDeadline = async (event, project) => {
    event.preventDefault();
    const value = new FormData(event.currentTarget).get("deadline");
    if (!value) return;
    setSavingDeadlineId(project._id);
    try { await dispatch(updateProjectDeadline({ id: project._id, deadline: new Date(value).toISOString(), role: "Teacher" })).unwrap(); }
    catch { /* The shared thunk displays the server message. */ }
    finally { setSavingDeadlineId(null); }
  };
  const saveProjectStatus = async (project, status) => {
    try {
      await dispatch(updateProjectStatus({ id: project._id, status, remarks: reviewRemarks[project._id] || "", role: "Teacher" })).unwrap();
      setReviewRemarks((current) => ({ ...current, [project._id]: "" }));
      await dispatch(fetchAssignedStudents());
    } catch { /* The status action reports the server message. */ }
  };
  const saveFeedback = async (event, project) => {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    setFeedbackError("");
    setSavingFeedbackId(project._id);
    try {
      await dispatch(addTeacherProjectFeedback({ projectId: project._id, title: formData.get("feedbackTitle"), message: formData.get("feedbackMessage"), type: formData.get("feedbackType") })).unwrap();
      form.reset();
    } catch (error) { setFeedbackError(typeof error === "string" ? error : "Feedback could not be shared. Please try again."); }
    finally { setSavingFeedbackId(null); }
  };

  return <main className="assigned-students">
    <div className="assigned-students__ambient" aria-hidden="true"><i /><i /><span /></div>
    <div className="assigned-students__inner">
      <header className="assigned-students__masthead"><span><BookOpen size={15} /> FACULTY FIELDNOTES <i /> PROJECT TEAM</span><small>YOUR WORKSPACE / 03</small></header>
      <section className="assigned-students__intro"><div><span className="assigned-students__kicker"><GraduationCap size={13} /> PEOPLE BEHIND THE PROJECTS</span><h1>Students you<br /><em>guide.</em></h1><p>Your supervision roster, with each student’s project progress and latest feedback in one place.</p></div><div className="assigned-students__seal" aria-hidden="true"><UsersRound size={27} /><span>GUIDANCE<br />IN PROGRESS</span><i /></div></section>

      <section className="assigned-students__metrics" aria-label="Roster summary"><article><span className="assigned-students__metric-icon"><UsersRound size={17} /></span><span><small>ASSIGNED STUDENTS</small><strong>{rosterLoading && !rosterStudents.length ? "—" : assignedStudentCount}</strong></span></article><article><span className="assigned-students__metric-icon"><BookOpen size={17} /></span><span><small>PROJECT PROPOSALS</small><strong>{projectCount}</strong></span></article><article><span className="assigned-students__metric-icon"><Check size={17} /></span><span><small>ACTIVE PROJECTS</small><strong>{activeCount}</strong></span></article></section>

      <section className="assigned-students__directory" aria-label="Assigned student directory">
        <header className="assigned-students__section-heading"><div><span className="assigned-students__kicker">YOUR ROSTER</span><h2>Project team</h2></div><span className="assigned-students__count"><b>{filteredStudentCount}</b> of {assignedStudentCount} students · {projectCount} proposals</span></header>
        <div className="assigned-students__filters"><label className="assigned-students__search"><Search size={17} /><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search student, department, or project" /></label><label className="assigned-students__select"><span className="sr-only">Filter by department</span><select value={department} onChange={(event) => setDepartment(event.target.value)}><option value="all">Every department</option>{departments.map((item) => <option value={item} key={item}>{item}</option>)}</select></label><label className="assigned-students__select"><span className="sr-only">Filter by project status</span><select value={status} onChange={(event) => setStatus(event.target.value)}><option value="all">Every project status</option><option value="pending">Under review</option><option value="approved">In progress</option><option value="completed">Completed</option><option value="rejected">Changes requested</option><option value="none">No project</option></select></label>{(query || department !== "all" || status !== "all") && <button className="assigned-students__clear" type="button" onClick={clearFilters}>Clear</button>}</div>

        {rosterLoading && !rosterStudents.length ? <div className="assigned-students__state" role="status"><span className="assigned-students__spinner" />Loading your roster…</div>
          : rosterError && !rosterStudents.length ? <div className="assigned-students__state assigned-students__state--error" role="alert"><CircleHelp size={20} /><strong>Roster could not be loaded</strong><p>{rosterError}</p><button type="button" onClick={() => dispatch(fetchAssignedStudents())}>Try again</button></div>
            : !filteredStudents.length ? <div className="assigned-students__state"><span className="assigned-students__empty-icon"><UsersRound size={21} /></span><strong>{rosterStudents.length ? "No students match this view" : "Your roster is empty"}</strong><p>{rosterStudents.length ? "Try another search or clear a filter." : "Students assigned to you by request or project administration will appear here."}</p>{rosterStudents.length > 0 && <button type="button" onClick={clearFilters}>Clear filters</button>}</div>
              : <div className="assigned-students__list">{filteredStudents.map((student, index) => {
                const rosterKey = student.rosterKey || student._id;
                const expanded = expandedStudentId === rosterKey;
                const project = student.project;
                return <article className={`assigned-student${expanded ? " is-expanded" : ""}`} key={rosterKey}>
                  <button className="assigned-student__summary" type="button" aria-expanded={expanded} onClick={() => setExpandedStudentId(expanded ? null : rosterKey)}>
                    <span className="assigned-student__index">{String(index + 1).padStart(2, "0")}</span><span className="assigned-student__avatar">{initials(student.name)}</span><span className="assigned-student__identity"><strong>{student.name}</strong><small>{student.department || "Department not listed"}</small></span><span className="assigned-student__project-title">{project?.title || "No project proposal"}</span><span className={`assigned-student__status${project ? ` assigned-student__status--${project.status}` : " assigned-student__status--none"}`}>{project ? statusLabels[project.status] || "Under review" : "No project"}</span><span className="assigned-student__toggle">{expanded ? <ChevronUp size={17} /> : <ChevronDown size={17} />}</span>
                  </button>
                  {expanded && <div className="assigned-student__details"><div className="assigned-student__contact"><span className="assigned-student__detail-icon"><Mail size={15} /></span><span><small>STUDENT EMAIL</small>{student.email ? <a href={`mailto:${student.email}`}>{student.email}</a> : <strong>Not provided</strong>}</span></div>
                    {project ? <><div className="assigned-student__project"><div className="assigned-student__project-head"><span><BookOpen size={15} /> PROJECT REGISTER</span><span>UPDATED {formatDate(project.updatedAt || project.createdAt)}</span></div><h3>{project.title}</h3><ProjectCountdown deadline={project.deadline} /><p>{project.description || "No project description has been added."}</p><div className="assigned-student__project-meta"><span><CalendarDays size={14} /> Deadline: {formatDate(project.deadline)}</span><span><FileText size={14} /> {project.fileCount} {project.fileCount === 1 ? "file" : "files"}</span><span><MessageSquareText size={14} /> {project.feedbackCount} {project.feedbackCount === 1 ? "feedback note" : "feedback notes"}</span></div>{project.status === "pending" && <section className="assigned-student__review"><span>PROPOSAL REVIEW</span><div><button type="button" onClick={() => saveProjectStatus(project, "approved")} disabled={savingProjectStatusId === project._id}>{savingProjectStatusId === project._id ? "Saving…" : <><Check size={14} /> Approve proposal</>}</button><form onSubmit={(event) => { event.preventDefault(); saveProjectStatus(project, "rejected"); }}><label><span>Reason for requesting changes</span><textarea required maxLength={750} rows={2} value={reviewRemarks[project._id] || ""} onChange={(event) => setReviewRemarks((current) => ({ ...current, [project._id]: event.target.value }))} placeholder="Explain the revisions needed" /></label><button type="submit" disabled={savingProjectStatusId === project._id || !reviewRemarks[project._id]?.trim()}><X size={14} /> Request changes</button></form></div></section>}{["pending", "approved"].includes(project.status) && <form className="assigned-student__deadline-form" onSubmit={(event) => saveDeadline(event, project)}><label><CalendarDays size={15} /><span>{project.deadline ? "Edit project deadline" : "Set project deadline"}</span><input name="deadline" type="datetime-local" defaultValue={dateTimeInput(project.deadline)} required /></label><button type="submit" disabled={savingDeadlineId === project._id}>{savingDeadlineId === project._id ? "Saving…" : project.deadline ? "Save change" : "Set deadline"}</button></form>}<form className="assigned-student__feedback-form" onSubmit={(event) => saveFeedback(event, project)}><header><MessageSquareText size={15} /><span>SHARE SUPERVISOR FEEDBACK</span></header><label><span>Feedback title</span><input name="feedbackTitle" maxLength={120} placeholder="A clear next step" required /></label><label><span>Feedback type</span><select name="feedbackType" defaultValue="general"><option value="general">Supervisor note</option><option value="positive">Encouragement</option><option value="negative">Revision requested</option></select></label><label><span>Message</span><textarea name="feedbackMessage" maxLength={1000} rows={3} placeholder="Share specific guidance with your student…" required /></label>{feedbackError && savingFeedbackId !== project._id && <p className="assigned-student__feedback-error" role="alert">{feedbackError}</p>}<button type="submit" disabled={savingFeedbackId === project._id}>{savingFeedbackId === project._id ? "Sharing…" : "Send feedback"}</button></form>{project.latestFeedback && <div className="assigned-student__feedback"><MessageSquareText size={15} /><span><small>LATEST FEEDBACK · {formatDate(project.latestFeedback.createdAt)}</small><strong>{project.latestFeedback.title}</strong><p>{project.latestFeedback.message}</p></span></div>}</div></> : <div className="assigned-student__no-project"><BookOpen size={17} /><span>This student has not submitted a project proposal yet.</span></div>}
                  </div>}
                </article>;
              })}</div>}
        {rosterError && rosterStudents.length > 0 && <div className="assigned-students__inline-error" role="alert">The roster could not be refreshed: {rosterError}<button type="button" onClick={() => dispatch(fetchAssignedStudents())} disabled={rosterLoading}><RefreshCw size={13} /> Retry</button></div>}
      </section>

      <footer className="assigned-students__footer"><span>PROJECT HUB <i /> FACULTY FIELDNOTES</span><span>GOOD GUIDANCE MAKES ROOM FOR GOOD WORK <GraduationCap size={13} /></span></footer>
    </div>
  </main>;
}
