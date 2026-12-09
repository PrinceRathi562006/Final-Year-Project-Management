import { useEffect, useMemo, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useOutletContext } from "react-router-dom";
import { AlertCircle, CalendarDays, Check, ChevronDown, Download, ExternalLink, FolderKanban, LoaderCircle, Search, X } from "lucide-react";
import { axiosInstance } from "../../lib/axios";
import { getAllProjects, updateProjectDeadline, updateProjectStatus } from "../../store/slices/projectSlice";
import { getAdminDashboardStats } from "../../store/slices/adminSlice";
import "./AdminRecords.css";

const readable = (value = "") => String(value).replace(/[_-]/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
const personName = (person) => typeof person === "object" ? person?.name || "Unknown" : person || "Unassigned";
const dateLabel = (date) => date ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(date)) : "Date unavailable";
const dateTimeInput = (value) => {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

const ProjectsPage = () => {
  const dispatch = useDispatch();
  const { theme = "light" } = useOutletContext() || {};
  const { projects = [], loading, updatingId, error } = useSelector((state) => state.project || {});
  const officeStats = useSelector((state) => state.admin?.stats || {});
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [selected, setSelected] = useState(null);
  const [deadlineDraft, setDeadlineDraft] = useState("");
  const [rejectingId, setRejectingId] = useState(null);
  const [rejectionRemarks, setRejectionRemarks] = useState("");
  const [fileError, setFileError] = useState("");

  useEffect(() => {
    dispatch(getAllProjects());
    dispatch(getAdminDashboardStats());
  }, [dispatch]);

  const filtered = useMemo(() => {
    const search = query.trim().toLowerCase();
    return projects.filter((project) => {
      const matchesStatus = status === "all" || project.status === status;
      const haystack = [project.title, project.description, personName(project.student), project.student?.email, project.supervisor?.name].join(" ").toLowerCase();
      return matchesStatus && (!search || haystack.includes(search));
    });
  }, [projects, query, status]);
  const counts = useMemo(() => projects.reduce((result, project) => { const key = project.status || "pending"; result[key] = (result[key] || 0) + 1; return result; }, {}), [projects]);

  const changeStatus = async (project, nextStatus, remarks = "") => {
    try {
      const updated = await dispatch(updateProjectStatus({ id: project._id, status: nextStatus, remarks })).unwrap();
      setSelected(updated);
      setRejectingId(null);
      setRejectionRemarks("");
    } catch { /* The thunk displays the server error and preserves the current project. */ }
  };

  const saveDeadline = async (event, project) => {
    event.preventDefault();
    const value = new FormData(event.currentTarget).get("deadline");
    if (!value) return;
    try {
      const updated = await dispatch(updateProjectDeadline({ id: project._id, deadline: new Date(value).toISOString() })).unwrap();
      setSelected(updated);
      setDeadlineDraft(dateTimeInput(updated.deadline));
    } catch { /* The thunk shows the server error and leaves the current deadline intact. */ }
  };
  const toggleProject = (project) => {
    if (selected?._id === project._id) { setSelected(null); setDeadlineDraft(""); }
    else { setSelected(project); setDeadlineDraft(dateTimeInput(project.deadline)); }
  };
  const openProjectFile = async (event, project, file, download = false) => {
    event.preventDefault();
    setFileError("");
    const preview = download ? null : window.open("about:blank", "_blank");
    try {
      const response = await axiosInstance.get(`/admin/projects/${encodeURIComponent(project._id)}/files/${encodeURIComponent(file._id)}`, { params: download ? { download: 1 } : undefined, responseType: "blob" });
      const url = URL.createObjectURL(response.data);
      if (preview) preview.location.href = url;
      else {
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = file.originalName || "project-file";
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
      }
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (failure) {
      preview?.close();
      setFileError(failure.response?.data?.message || "This project file could not be opened.");
    }
  };

  return (
    <main className="ar-page" data-theme={theme}>
      <div className="ar-shell">
        <header className="ar-heading">
          <div><span className="ar-kicker">FIELDNOTES / PROJECT ATLAS</span><h1>Project <em>atlas.</em></h1><p>Review student proposals, follow their progress, and keep project files close at hand.</p></div>
          <div className="ar-seal" aria-hidden="true"><FolderKanban size={22} /><span>STUDENT<br />PROJECTS</span></div>
        </header>
        <section className="ar-stat-grid" aria-label="Project totals">
          {[ ["All projects", projects.length], ["Awaiting review", counts.pending || 0], ["Students unassigned", officeStats.unassignedStudents ?? "—"], ["Upcoming milestones", officeStats.upcomingDeadlines ?? "—"] ].map(([label, value]) => <article className="ar-stat" key={label}><span>{label}</span><strong>{value}</strong></article>)}
        </section>
        <section className="ar-section">
          <div className="ar-section-heading"><div><span className="ar-kicker">THE PROJECT REGISTER</span><h2>Submitted work</h2></div><button className="ar-button ar-button--quiet" type="button" onClick={() => dispatch(getAllProjects())} disabled={loading}><LoaderCircle size={15} className={loading ? "ar-spin" : ""} /> Refresh</button></div>
          <div className="ar-toolbar"><label className="ar-search"><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search projects or students" aria-label="Search projects or students" /></label><label className="ar-select"><span className="sr-only">Filter project status</span><select value={status} onChange={(event) => setStatus(event.target.value)}><option value="all">Every status</option><option value="pending">Pending review</option><option value="approved">Approved</option><option value="rejected">Rejected</option><option value="completed">Completed</option></select><ChevronDown size={15} /></label></div>
          <div className="ar-result-line"><span>{filtered.length} {filtered.length === 1 ? "project" : "projects"}</span><span>Student proposals and progress</span></div>
          {error && <div className="ar-alert" role="alert"><AlertCircle size={17} />{error}<button type="button" onClick={() => dispatch(getAllProjects())}>Try again</button></div>}
          {loading && !projects.length ? <div className="ar-state" role="status"><LoaderCircle className="ar-spin" size={22} /><strong>Loading project register</strong><span>Gathering submitted proposals…</span></div> : filtered.length ? <div className="ar-project-list">{filtered.map((project, index) => <article className={`ar-project ${selected?._id === project._id ? "is-selected" : ""}`} key={project._id}>
            <button className="ar-project-main" type="button" onClick={() => toggleProject(project)} aria-expanded={selected?._id === project._id}>
              <span className="ar-project-index">{String(index + 1).padStart(2, "0")}</span><span className="ar-project-copy"><strong>{project.title || "Untitled project"}</strong><small>{personName(project.student)}{project.student?.email ? ` · ${project.student.email}` : ""}</small><span className="ar-project-description">{project.description || "No description provided."}</span></span><span className={`ar-status ar-status--${project.status || "pending"}`}><i />{readable(project.status || "pending")}</span><ChevronDown className="ar-disclosure" size={17} />
            </button>
            {selected?._id === project._id && <div className="ar-project-detail"><div className="ar-project-facts"><span><small>Supervisor</small><strong>{personName(project.supervisor)}</strong></span><span><small>Submitted</small><strong>{dateLabel(project.createdAt)}</strong></span><span><small>Files</small><strong>{project.files?.length || 0}</strong></span></div><p>{project.description || "No project description was provided."}</p>
              {project.team && <section className="ar-team-roster"><div className="ar-team-roster__heading"><h3>{project.team.name || "Project group"}</h3><span>{project.team.status || "approved"} group</span></div>{(project.team.members || project.teamMembers || []).map((member) => { const leader = String(member._id) === String(project.team.leader?._id || project.team.leader); return <article key={member._id}><div><strong>{member.name}</strong>{leader && <b>★ Team leader</b>}<small>{member.rollNo || "Roll number not set"} · {member.department || "Department not set"}</small><small>{member.email || "Email not set"} · {member.supervisor?.name || "Supervisor not assigned"}</small></div></article>; })}</section>}
              {!!project.files?.length && <div className="ar-files"><h3>Project files</h3>{fileError && <p role="alert">{fileError}</p>}{project.files.map((file, fileIndex) => <div className="ar-file-row" key={file._id || `${file.originalName}-${fileIndex}`}><span>{file.originalName || `Project file ${fileIndex + 1}`}</span><div><button type="button" onClick={(event) => openProjectFile(event, project, file)} aria-label={`View ${file.originalName || "project file"}`}><ExternalLink size={14} /> View</button><button type="button" onClick={(event) => openProjectFile(event, project, file, true)} aria-label={`Download ${file.originalName || "project file"}`}><Download size={14} /> Download</button></div></div>)}</div>}
              { ["pending", "approved"].includes(project.status) && <form className="ar-project-deadline" onSubmit={(event) => saveDeadline(event, project)}><label><CalendarDays size={15} /><span>Project deadline</span><input name="deadline" type="datetime-local" value={selected?._id === project._id ? deadlineDraft : dateTimeInput(project.deadline)} onChange={(event) => setDeadlineDraft(event.target.value)} required /></label><button className="ar-button ar-button--good" type="submit" disabled={updatingId === project._id}>{updatingId === project._id ? <LoaderCircle size={14} className="ar-spin" /> : <Check size={14} />}{project.deadline ? "Save deadline" : "Set deadline"}</button></form>}
              {rejectingId === project._id && <form className="ar-rejection-form" onSubmit={(event) => { event.preventDefault(); changeStatus(project, "rejected", rejectionRemarks); }}><label htmlFor={`remarks-${project._id}`}>Reason for requesting changes</label><textarea id={`remarks-${project._id}`} value={rejectionRemarks} onChange={(event) => setRejectionRemarks(event.target.value)} maxLength={750} rows={3} placeholder="Tell the student what to revise…" required /><div><button className="ar-button ar-button--danger" type="submit" disabled={updatingId === project._id || !rejectionRemarks.trim()}>{updatingId === project._id ? <LoaderCircle size={14} className="ar-spin" /> : <X size={14} />} Send revision request</button><button className="ar-button ar-button--quiet" type="button" onClick={() => { setRejectingId(null); setRejectionRemarks(""); }}>Cancel</button></div></form>}
              <div className="ar-actions"><span className="ar-action-note">Update proposal status</span>{project.status !== "approved" && <button className="ar-button ar-button--good" type="button" disabled={updatingId === project._id} onClick={() => changeStatus(project, "approved")}><Check size={15} /> Approve</button>}{project.status !== "rejected" && <button className="ar-button ar-button--danger" type="button" disabled={updatingId === project._id} onClick={() => { setRejectingId(project._id); setRejectionRemarks(""); }}><X size={15} /> Reject</button>}{project.status !== "completed" && project.status === "approved" && <button className="ar-button ar-button--quiet" type="button" disabled={updatingId === project._id} onClick={() => changeStatus(project, "completed")}><Check size={15} /> Mark complete</button>}{updatingId === project._id && <LoaderCircle size={17} className="ar-spin" aria-label="Saving status" />}</div>
            </div>}
          </article>)}</div> : <div className="ar-state"><FolderKanban size={25} /><strong>{projects.length ? "No matching projects" : "No projects submitted yet"}</strong><span>{projects.length ? "Change your search or status filter." : "Student proposals will appear here when submitted."}</span>{(query || status !== "all") && <button className="ar-button ar-button--quiet" type="button" onClick={() => { setQuery(""); setStatus("all"); }}>Clear filters</button>}</div>}
        </section>
        <footer className="ar-footer"><span>PROJECT ATLAS</span><i /> <span>PROJECT OFFICE</span><span>REVIEW WITH CARE</span></footer>
      </div>
    </main>
  );
};

export default ProjectsPage;
