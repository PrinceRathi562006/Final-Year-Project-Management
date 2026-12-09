import { useEffect, useMemo, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useOutletContext } from "react-router-dom";
import { AlertCircle, CalendarDays, Check, ChevronDown, Clock3, LoaderCircle, Pencil, Plus, Trash2, X } from "lucide-react";
import { createDeadline, deleteDeadline, getDeadlines, updateDeadline } from "../../store/slices/deadlineSlice";
import { getAllProjects } from "../../store/slices/projectSlice";
import WorkspaceDialog from "../../components/WorkspaceDialog";
import "./AdminRecords.css";

const dateInput = (value) => {
  if (!value) return "";
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const formatDate = (value) => value ? new Intl.DateTimeFormat(undefined, { dateStyle: "full", timeStyle: "short" }).format(new Date(value)) : "Date not set";
const dayState = (value) => {
  const difference = Math.ceil((new Date(value).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 86400000);
  if (difference < 0) return { label: "Past due", tone: "past" };
  if (difference === 0) return { label: "Due today", tone: "today" };
  if (difference === 1) return { label: "Due tomorrow", tone: "soon" };
  return { label: `${difference} days left`, tone: "upcoming" };
};

const emptyForm = { name: "", dueDate: "", projectId: "" };

const DeadlinesPage = () => {
  const dispatch = useDispatch();
  const { theme = "light" } = useOutletContext() || {};
  const { deadlines = [], loading, saving, deletingId, error } = useSelector((state) => state.deadline || {});
  const projects = useSelector((state) => state.project?.projects || []);
  const [form, setForm] = useState(emptyForm);
  const [editing, setEditing] = useState(null);
  const [formError, setFormError] = useState("");
  const [filter, setFilter] = useState("all");
  const [confirmingDelete, setConfirmingDelete] = useState(null);

  useEffect(() => { dispatch(getDeadlines()); dispatch(getAllProjects()); }, [dispatch]);
  const upcomingCount = useMemo(() => deadlines.filter((item) => new Date(item.dueDate) >= new Date()).length, [deadlines]);
  const visible = useMemo(() => deadlines.filter((item) => filter === "all" || (filter === "upcoming" ? new Date(item.dueDate) >= new Date() : new Date(item.dueDate) < new Date())), [deadlines, filter]);

  const reset = () => { setForm(emptyForm); setEditing(null); setFormError(""); };
  const beginEdit = (deadline) => {
    setEditing(deadline._id);
    setForm({ name: deadline.name || "", dueDate: dateInput(deadline.dueDate), projectId: deadline.project?._id || deadline.project || "" });
    setFormError("");
    document.querySelector(".ar-deadline-form")?.scrollIntoView({ behavior: "smooth", block: "center" });
  };
  const save = async (event) => {
    event.preventDefault();
    setFormError("");
    if (!form.name.trim() || !form.dueDate) { setFormError("Add a title and due date before saving."); return; }
    const payload = { name: form.name.trim(), dueDate: new Date(form.dueDate).toISOString(), projectId: form.projectId || null };
    try {
      if (editing) await dispatch(updateDeadline({ id: editing, data: payload })).unwrap();
      else await dispatch(createDeadline(payload)).unwrap();
      reset();
    } catch (saveError) { setFormError(typeof saveError === "string" ? saveError : "Could not save this deadline. Please try again."); }
  };
  const remove = async (deadline) => {
    setConfirmingDelete(deadline);
  };
  const confirmRemove = async () => {
    if (!confirmingDelete) return;
    try {
      await dispatch(deleteDeadline(confirmingDelete._id)).unwrap();
      setConfirmingDelete(null);
    } catch { /* The thunk displays the server error. */ }
  };

  return (
    <main className="ar-page" data-theme={theme}>
      <div className="ar-shell">
        <header className="ar-heading"><div><span className="ar-kicker">FIELDNOTES / ACADEMIC CALENDAR</span><h1>Project <em>milestones.</em></h1><p>Set shared dates for the project cycle and keep students aware of what comes next.</p></div><div className="ar-seal" aria-hidden="true"><CalendarDays size={22} /><span>DATES<br />& MILESTONES</span></div></header>
        <section className="ar-stat-grid ar-stat-grid--deadlines" aria-label="Deadline totals"><article className="ar-stat"><span>All milestones</span><strong>{deadlines.length}</strong></article><article className="ar-stat"><span>Upcoming</span><strong>{upcomingCount}</strong></article><article className="ar-stat"><span>Past due</span><strong>{deadlines.length - upcomingCount}</strong></article></section>

        <div className="ar-deadline-layout">
          <section className="ar-section ar-deadline-list-section"><div className="ar-section-heading"><div><span className="ar-kicker">THE ACADEMIC CALENDAR</span><h2>Milestones</h2></div><label className="ar-select"><span className="sr-only">Filter deadlines</span><select value={filter} onChange={(event) => setFilter(event.target.value)}><option value="all">All dates</option><option value="upcoming">Upcoming</option><option value="past">Past due</option></select><ChevronDown size={15} /></label></div>
            <div className="ar-result-line"><span>{visible.length} {visible.length === 1 ? "milestone" : "milestones"}</span><span>Sorted by due date</span></div>
            {error && <div className="ar-alert" role="alert"><AlertCircle size={17} />{error}<button type="button" onClick={() => dispatch(getDeadlines())}>Try again</button></div>}
            {loading && !deadlines.length ? <div className="ar-state" role="status"><LoaderCircle size={22} className="ar-spin" /><strong>Loading milestones</strong><span>Checking the academic calendar…</span></div> : visible.length ? <div className="ar-deadline-list">{visible.map((deadline, index) => { const state = dayState(deadline.dueDate); return <article className="ar-deadline" key={deadline._id}><div className="ar-date-card"><strong>{new Intl.DateTimeFormat(undefined, { day: "2-digit" }).format(new Date(deadline.dueDate))}</strong><span>{new Intl.DateTimeFormat(undefined, { month: "short" }).format(new Date(deadline.dueDate))}</span></div><div className="ar-deadline-copy"><span className="ar-deadline-number">MILESTONE {String(index + 1).padStart(2, "0")}</span><h3>{deadline.name}</h3><p><Clock3 size={13} />{formatDate(deadline.dueDate)}</p><small>{deadline.project?.title || (deadline.project ? "Linked project" : "Applies to all projects")}</small><span className={`ar-due ar-due--${state.tone}`}>{state.label}</span></div><div className="ar-deadline-actions"><button className="ar-icon-button" type="button" onClick={() => beginEdit(deadline)} aria-label={`Edit ${deadline.name}`} title="Edit deadline"><Pencil size={15} /></button><button className="ar-icon-button ar-icon-button--danger" type="button" onClick={() => remove(deadline)} disabled={deletingId === deadline._id} aria-label={`Delete ${deadline.name}`} title="Delete deadline">{deletingId === deadline._id ? <LoaderCircle size={15} className="ar-spin" /> : <Trash2 size={15} />}</button></div></article>; })}</div> : <div className="ar-state"><CalendarDays size={25} /><strong>{deadlines.length ? "No dates in this view" : "No milestones scheduled"}</strong><span>{deadlines.length ? "Choose another filter to see more dates." : "Add a milestone to start the shared project calendar."}</span>{deadlines.length > 0 && <button className="ar-button ar-button--quiet" type="button" onClick={() => setFilter("all")}>Show all dates</button>}</div>}
          </section>

          <aside className="ar-deadline-form-wrap"><form className="ar-deadline-form" onSubmit={save}><span className="ar-kicker">{editing ? "EDIT THE SCHEDULE" : "ADD TO THE CALENDAR"}</span><h2>{editing ? "Revise milestone" : "New milestone"}</h2><p>Dates are shown to students and faculty in their project workspace.</p><label className="ar-field"><span>Milestone title</span><input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} maxLength={100} placeholder="e.g. Final presentation" required /></label><label className="ar-field"><span>Due date and time</span><input type="datetime-local" value={form.dueDate} onChange={(event) => setForm({ ...form, dueDate: event.target.value })} required /></label><label className="ar-field"><span>Project</span><span className="ar-select ar-select--full"><select value={form.projectId} onChange={(event) => setForm({ ...form, projectId: event.target.value })}><option value="">All projects</option>{projects.map((project) => <option value={project._id} key={project._id}>{project.title || "Untitled project"}</option>)}</select><ChevronDown size={15} /></span></label>{formError && <div className="ar-form-error" role="alert"><AlertCircle size={15} />{formError}</div>}<div className="ar-form-actions"><button className="ar-button ar-button--good" type="submit" disabled={saving}>{saving ? <LoaderCircle size={15} className="ar-spin" /> : editing ? <Check size={15} /> : <Plus size={15} />}{editing ? "Save changes" : "Add milestone"}</button>{editing && <button className="ar-button ar-button--quiet" type="button" onClick={reset}><X size={15} /> Cancel</button>}</div></form><div className="ar-calendar-note"><CalendarDays size={18} /><div><strong>One shared schedule</strong><span>Project linked dates help teams stay aligned. Leave project set to all projects for general milestones.</span></div></div></aside>
        </div>
        <footer className="ar-footer"><span>ACADEMIC CALENDAR</span><i /><span>PROJECT OFFICE</span><span>PLAN AHEAD</span></footer>
        <WorkspaceDialog open={Boolean(confirmingDelete)} eyebrow="ACADEMIC CALENDAR" title="Delete this milestone?" description={`“${confirmingDelete?.name || "This milestone"}” will be permanently removed from the shared schedule.`} submitLabel="Delete milestone" destructive busy={deletingId === confirmingDelete?._id} onCancel={() => { if (deletingId !== confirmingDelete?._id) setConfirmingDelete(null); }} onSubmit={confirmRemove} />
      </div>
    </main>
  );
};

export default DeadlinesPage;
