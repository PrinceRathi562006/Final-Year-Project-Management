import { useEffect, useMemo, useRef, useState } from "react";
import { axiosInstance } from "../lib/axios";
import ProjectTaskBoard from "./ProjectTaskBoard";
import WorkspaceDialog from "../components/WorkspaceDialog";
import "./WorkspaceTools.css";

const WorkspaceTools = ({ userRole }) => {
  const [projects, setProjects] = useState([]);
  const [projectPage, setProjectPage] = useState(1);
  const [projectPages, setProjectPages] = useState(1);
  const [announcements, setAnnouncements] = useState([]);
  const [reports, setReports] = useState(null);
  const [details, setDetails] = useState({});
  const [activeTaskProject, setActiveTaskProject] = useState(null);
  const [calendar, setCalendar] = useState([]);
  const [emailPreference, setEmailPreference] = useState(true);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("");
  const [yearFilter, setYearFilter] = useState("");
  const [supervisorFilter, setSupervisorFilter] = useState("");
  const [notice, setNotice] = useState({ title: "", message: "" });
  const [error, setError] = useState("");
  const [dialog, setDialog] = useState(null);
  const [dialogBusy, setDialogBusy] = useState(false);
  const [dialogError, setDialogError] = useState("");
  const load = async (search = query, page = projectPage) => {
    setError("");
    try {
      const [archive, news, events, preferences] = await Promise.all([
        axiosInstance.get("/workspace/archive", {
          params: {
            q: search,
            status: statusFilter,
            department: departmentFilter,
            year: yearFilter,
            supervisor: supervisorFilter,
            page,
            limit: 50,
          },
        }),
        axiosInstance.get("/workspace/announcements"),
        axiosInstance.get("/workspace/calendar"),
        axiosInstance.get("/workspace/preferences"),
      ]);
      setProjects(archive.data.data.projects);
      setProjectPage(archive.data.data.page || page);
      setProjectPages(Math.max(1, archive.data.data.pages || 1));
      setCalendar(events.data.data.events);
      setEmailPreference(
        preferences.data.data.notificationPreferences.projectEmails !== false,
      );
      const workspaces = await Promise.all(
        archive.data.data.projects.map(async (project) => {
          try {
            return [
              project._id,
              (await axiosInstance.get(`/workspace/projects/${project._id}`))
                .data.data,
            ];
          } catch {
            return [project._id, null];
          }
        }),
      );
      setDetails(Object.fromEntries(workspaces.filter(([, value]) => value)));
      setAnnouncements(news.data.data.announcements);
      if (userRole === "Admin")
        setReports((await axiosInstance.get("/workspace/reports")).data.data);
    } catch (err) {
      setError(
        err.response?.data?.message || "Could not load project workspace.",
      );
    }
  };
  const loadRef = useRef(load);
  loadRef.current = load;
  const dashboard = useMemo(() => {
    const projectDetails = Object.values(details);
    const tasks = projectDetails.flatMap((detail) => detail.tasks || []);
    const done = tasks.filter((task) => task.status === "done").length;
    const overdue = tasks.filter((task) => task.status !== "done" && task.dueDate && new Date(task.dueDate) < new Date()).length;
    const dueSoon = tasks.filter((task) => task.status !== "done" && task.dueDate && new Date(task.dueDate) >= new Date() && new Date(task.dueDate) <= Date.now() + 7 * 86400000).length;
    const hours = tasks.flatMap((task) => task.timeEntries || []).reduce((total, entry) => total + Number(entry.hours || 0), 0);
    const workload = tasks.filter((task) => task.status !== "done" && task.assignee).reduce((counts, task) => {
      const name = task.assignee.name || "Project member";
      counts[name] = (counts[name] || 0) + 1;
      return counts;
    }, {});
    const recent = projectDetails.flatMap((detail) => detail.activity || []).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 5);
    return { tasks, done, overdue, dueSoon, hours, progress: tasks.length ? Math.round((done / tasks.length) * 100) : 0, workload: Object.entries(workload).sort((a, b) => b[1] - a[1]).slice(0, 5), recent };
  }, [details]);
  useEffect(() => {
    loadRef.current();
  }, [userRole]);
  const createAnnouncement = async (event) => {
    event.preventDefault();
    try {
      await axiosInstance.post("/workspace/announcements", {
        ...notice,
        audience: ["Student", "Teacher"],
      });
      setNotice({ title: "", message: "" });
      await load(query);
    } catch (err) {
      setError(
        err.response?.data?.message || "Announcement could not be published.",
      );
    }
  };
  const openDialog = (kind, project, milestone = null) => {
    setDialogError("");
    setDialog({ kind, project, milestone });
  };
  const closeDialog = () => {
    if (dialogBusy) return;
    setDialog(null);
    setDialogError("");
  };
  const submitDialog = async (values) => {
    if (!dialog) return;
    const { kind, project, milestone } = dialog;
    setDialogBusy(true);
    setDialogError("");
    try {
      if (kind === "milestone") await axiosInstance.post(`/workspace/projects/${project._id}/milestones`, { title: values.title.trim(), dueDate: values.dueDate });
      if (kind === "contribution") await axiosInstance.post(`/workspace/projects/${project._id}/contributions`, { description: values.description.trim(), hours: Number(values.hours) });
      if (kind === "rubric") await axiosInstance.post(`/workspace/projects/${project._id}/rubric`, { criterion: values.criterion.trim(), score: Number(values.score) });
      if (kind === "peerReview") await axiosInstance.post(`/workspace/projects/${project._id}/peer-reviews`, { reviewee: values.reviewee, score: Number(values.score), comment: values.comment.trim() });
      if (kind === "completeMilestone") await axiosInstance.patch(`/workspace/projects/${project._id}/milestones/${milestone._id}`, { status: "completed" });
      setDialog(null);
      await load(query);
    } catch (requestError) {
      setDialogError(requestError.response?.data?.message || "That change could not be saved. Please try again.");
    } finally {
      setDialogBusy(false);
    }
  };
  const toggleEmails = async (event) => {
    const enabled = event.target.checked;
    setEmailPreference(enabled);
    try {
      await axiosInstance.patch("/workspace/preferences", {
        projectEmails: enabled,
      });
    } catch (err) {
      setEmailPreference(!enabled);
      setError(err.response?.data?.message || "Preference could not be saved.");
    }
  };
  const downloadReport = () => {
    if (!reports) return;
    const rows = [
      ["Report", "Category", "Count", "Completed", "Overdue", "Health", "Hours"],
      ...Object.entries(reports).flatMap(([group, values]) =>
        values.map((item) => [
          group,
          item._id || item.supervisor || item.assignee || item.member || item.project || "Unassigned",
          item.count ?? item.total ?? "",
          item.completed ?? "",
          item.overdue ?? "",
          item.health ?? "",
          item.hours ?? "",
        ]),
      ),
    ];
    const csv = rows
      .map((row) =>
        row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(","),
      )
      .join("\r\n");
    const url = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "projecthub-report.csv";
    anchor.click();
    URL.revokeObjectURL(url);
  };
  const dialogConfig = dialog ? (() => {
    if (dialog.kind === "milestone") return { eyebrow: dialog.project.title, title: "Add a milestone", description: "Give the project a clear next checkpoint.", submitLabel: "Add milestone", fields: [{ name: "title", label: "Milestone title", maxLength: 160, placeholder: "e.g. Submit the first prototype" }, { name: "dueDate", label: "Due date", type: "date" }] };
    if (dialog.kind === "contribution") return { eyebrow: dialog.project.title, title: "Log your contribution", description: "Record the work you completed for this project.", submitLabel: "Save contribution", fields: [{ name: "description", label: "What did you work on?", type: "textarea", maxLength: 2000, placeholder: "Describe your contribution…" }, { name: "hours", label: "Hours spent", type: "number", min: 0.1, max: 24, step: 0.1, placeholder: "1" }] };
    if (dialog.kind === "rubric") return { eyebrow: dialog.project.title, title: "Score the project", description: "Add an assessment criterion and its score.", submitLabel: "Save score", fields: [{ name: "criterion", label: "Assessment criterion", maxLength: 120, placeholder: "e.g. Research quality" }, { name: "score", label: "Score (0–100)", type: "number", min: 0, max: 100, step: 1, placeholder: "80" }] };
    if (dialog.kind === "peerReview") {
      const teammates = (dialog.project.teamMembers || []).filter((member) => member._id !== dialog.project.student?._id);
      return { eyebrow: dialog.project.title, title: "Review a teammate", description: "Share a fair score and useful feedback with your project team.", submitLabel: "Submit review", fields: [{ name: "reviewee", label: "Teammate", type: "select", options: teammates.map((member) => ({ value: member._id, label: member.name || "Project teammate" })) }, { name: "score", label: "Contribution score (1–5)", type: "number", min: 1, max: 5, step: 1, placeholder: "5" }, { name: "comment", label: "Comment", type: "textarea", required: false, maxLength: 1000, placeholder: "Add a helpful note…" }] };
    }
    return { eyebrow: dialog.project.title, title: "Mark milestone complete?", description: `“${dialog.milestone.title}” will be marked as completed.`, submitLabel: "Mark complete", fields: [] };
  })() : null;
  return (
    <main className="workspace-hub">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[.2em] text-indigo-600">
            ProjectHub workspace
          </p>
          <h1 className="mt-2 text-3xl font-bold">Projects in motion.</h1>
          <p className="mt-2 text-slate-500">
            Milestones, activity, contribution logs, assessment and
            announcements.
          </p>
        </div>
        <div className="workspace-hub__seal" aria-label={`${projects.length} projects in your workspace`}><strong>{String(projects.length).padStart(2, "0")}</strong><span>PROJECTS<br />IN VIEW</span><i /></div>
        <a
          className="px-4 py-2 font-medium text-white bg-indigo-600 rounded-lg"
          href={`${axiosInstance.defaults.baseURL}/workspace/calendar.ics`}
          target="_blank"
          rel="noreferrer"
        >
          Download calendar
        </a>
      </header>
      {error && (
        <p role="alert" className="p-3 rounded-lg bg-rose-50 text-rose-700">
          {error}
        </p>
      )}
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6" aria-label="Task dashboard">
        {[["Completion", `${dashboard.progress}%`], ["Open tasks", dashboard.tasks.length - dashboard.done], ["Completed", dashboard.done], ["Overdue", dashboard.overdue], ["Due this week", dashboard.dueSoon], ["Hours logged", dashboard.hours.toFixed(1)]].map(([label, value]) => <article className="rounded-xl border bg-white p-4 shadow-sm" key={label}><p className="text-xs uppercase tracking-wider text-slate-500">{label}</p><strong className="mt-2 block text-2xl text-slate-800">{value}</strong>{label === "Completion" && <progress className="mt-2 h-2 w-full accent-emerald-700" max="100" value={dashboard.progress} aria-label={`Task completion ${dashboard.progress}%`} />}</article>)}
      </section>
      {!!dashboard.tasks.length && <section className="grid gap-4 lg:grid-cols-2">
        <article className="rounded-2xl border bg-white p-5 shadow-sm"><h2 className="font-semibold">Team workload</h2>{dashboard.workload.length ? <ul className="mt-3 space-y-2">{dashboard.workload.map(([name, count]) => <li className="flex justify-between text-sm" key={name}><span>{name}</span><strong>{count} open</strong></li>)}</ul> : <p className="mt-3 text-sm text-slate-500">Assign open tasks to see workload.</p>}</article>
        <article className="rounded-2xl border bg-white p-5 shadow-sm"><h2 className="font-semibold">Recent project activity</h2>{dashboard.recent.length ? <ul className="mt-3 space-y-2">{dashboard.recent.map((item) => <li className="flex justify-between gap-2 text-sm" key={item._id}><span>{item.action}: {item.details}</span><time className="shrink-0 text-xs text-slate-400">{new Date(item.createdAt).toLocaleDateString()}</time></li>)}</ul> : <p className="mt-3 text-sm text-slate-500">Project activity will appear here.</p>}</article>
      </section>}
      <section className="workspace-projects p-5 bg-white border shadow-sm rounded-2xl">
        <div className="workspace-projects__head flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-xl font-semibold">Project archive</h2>
            <p className="text-sm text-slate-500">
              Search projects you are allowed to view.
            </p>
          </div>
          <form
            className="flex flex-wrap gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              load(query, 1);
            }}
          >
            <input
              className="px-3 py-2 border rounded-lg"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search projects"
            />
            <select
              className="px-3 py-2 border rounded-lg"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">Any status</option>
              {["pending", "approved", "rejected", "completed"].map(
                (status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ),
              )}
            </select>
            <input
              className="w-32 px-3 py-2 border rounded-lg"
              value={departmentFilter}
              onChange={(e) => setDepartmentFilter(e.target.value)}
              placeholder="Department"
            />
            <input
              className="w-24 px-3 py-2 border rounded-lg"
              inputMode="numeric"
              value={yearFilter}
              onChange={(e) => setYearFilter(e.target.value)}
              placeholder="Year"
            />
            <input
              className="px-3 py-2 border rounded-lg w-36"
              value={supervisorFilter}
              onChange={(e) => setSupervisorFilter(e.target.value)}
              placeholder="Supervisor ID"
            />
            <button className="px-4 py-2 border rounded-lg">Search</button>
          </form>
        </div>
        <div className="workspace-projects__list grid gap-3">
          {projects.map((project) => {
            const data = details[project._id];
            return (
              <article key={project._id} className="workspace-project p-4 border rounded-xl">
                <div className="workspace-project__head flex flex-wrap justify-between gap-2">
                  <div>
                    <h3 className="font-semibold">{project.title}</h3>
                    <p className="mt-1 text-sm text-slate-500">
                      {project.student?.name} ·{" "}
                      {project.student?.department || "Department not set"} ·{" "}
                      {project.status}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button onClick={() => setActiveTaskProject(activeTaskProject === project._id ? null : project._id)} className="rounded-lg border px-3 py-1.5 text-sm">{activeTaskProject === project._id ? "Close board" : "Task board"}</button>
                    <button
                      onClick={() => openDialog("milestone", project)}
                      className="rounded-lg border px-3 py-1.5 text-sm"
                    >
                      Add milestone
                    </button>
                    {userRole === "Student" && (
                      <button
                        onClick={() => openDialog("contribution", project)}
                        className="rounded-lg border px-3 py-1.5 text-sm"
                      >
                        Log contribution
                      </button>
                    )}
                    {userRole !== "Student" && (
                      <button
                        onClick={() => openDialog("rubric", project)}
                        className="rounded-lg border px-3 py-1.5 text-sm"
                      >
                        Score rubric
                      </button>
                    )}
                  </div>
                </div>
                <p className="mt-3 text-sm line-clamp-2 text-slate-600">
                  {project.description}
                </p>
                <p className="mt-2 text-xs text-slate-500">
                  Supervisor: {project.supervisor?.name || "Unassigned"} ·
                  Updated {new Date(project.updatedAt).toLocaleDateString()}
                </p>
                {activeTaskProject === project._id && <ProjectTaskBoard project={project} initialTasks={data?.tasks || []} milestones={data?.milestones || []} initialWorkspace={data || {}} canEditGithub={userRole === "Student" || userRole === "Admin"} onRefresh={(updated) => setDetails((current) => ({ ...current, [project._id]: updated }))} />}
                {data && (
                  <div className="workspace-project__details grid gap-4 pt-4 mt-4 border-t md:grid-cols-2">
                    <div className="workspace-project__detail">
                      <h4 className="text-sm font-semibold">Milestones</h4>
                      {data.milestones?.length ? (
                        <ul className="mt-2 space-y-2">
                          {data.milestones.map((item) => (
                            <li
                              key={item._id}
                              className="flex items-center justify-between gap-2 p-2 text-sm rounded-lg bg-slate-50"
                            >
                              <span>
                                {item.title}{" "}
                                <small className="text-slate-500">
                                  ·{" "}
                                  {new Date(item.dueDate).toLocaleDateString()}{" "}
                                  · {item.status}
                                </small>
                              </span>
                              {item.status !== "completed" && (
                                <button
                                  className="text-xs text-indigo-600"
                                  onClick={() =>
                                    openDialog("completeMilestone", project, item)
                                  }
                                >
                                  Complete
                                </button>
                              )}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="mt-2 text-sm text-slate-400">
                          No milestones recorded.
                        </p>
                      )}
                    </div>
                    <div className="workspace-project__detail">
                      <h4 className="text-sm font-semibold">Recent activity</h4>
                      {data.activity?.length ? (
                        <ul className="mt-2 space-y-1 text-sm text-slate-600">
                          {data.activity
                            .slice(-4)
                            .reverse()
                            .map((item) => (
                              <li key={item._id}>
                                {item.action}: {item.details}{" "}
                                <small className="text-slate-400">
                                  ·{" "}
                                  {new Date(
                                    item.createdAt,
                                  ).toLocaleDateString()}
                                </small>
                              </li>
                            ))}
                        </ul>
                      ) : (
                        <p className="mt-2 text-sm text-slate-400">
                          Activity will appear here as your team works.
                        </p>
                      )}
                    </div>
                    <div className="workspace-project__detail">
                      <h4 className="text-sm font-semibold">
                        Team contributions
                      </h4>
                      {data.contributions?.length ? (
                        <ul className="mt-2 space-y-1 text-sm">
                          {data.contributions.slice(-4).map((item) => (
                            <li key={item._id}>
                              {item.student?.name}: {item.description}{" "}
                              <small className="text-slate-500">
                                ({item.hours}h)
                              </small>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="mt-2 text-sm text-slate-400">
                          No contribution logs yet.
                        </p>
                      )}
                    </div>
                    <div className="workspace-project__detail">
                      <h4 className="text-sm font-semibold">
                        Assessment rubric
                      </h4>
                      {data.rubricScores?.length ? (
                        <ul className="mt-2 space-y-1 text-sm">
                          {data.rubricScores.map((item) => (
                            <li key={item._id}>
                              {item.criterion}:{" "}
                              <strong>
                                {item.score}/{item.maxScore}
                              </strong>{" "}
                              <small className="text-slate-500">
                                · {item.assessedBy?.name}
                              </small>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="mt-2 text-sm text-slate-400">
                          No assessment scores yet.
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </article>
            );
          })}
          {projects.length === 0 && (
            <p className="p-5 rounded-lg bg-slate-50 text-slate-500">
              No matching projects found.
            </p>
          )}
        </div>
        {projectPages > 1 && <nav className="workspace-projects__pagination" aria-label="Project archive pages"><span>Page {projectPage} of {projectPages}</span><div><button type="button" disabled={projectPage <= 1} onClick={() => load(query, projectPage - 1)}>Previous</button><button type="button" disabled={projectPage >= projectPages} onClick={() => load(query, projectPage + 1)}>Next</button></div></nav>}
      </section>
      {userRole === "Student" &&
        projects.some((project) => project.teamMembers?.length > 1) && (
          <section className="p-5 bg-white border shadow-sm rounded-2xl">
            <h2 className="text-xl font-semibold">Peer evaluations</h2>
            <p className="mb-3 text-sm text-slate-500">
              Review a teammate’s project contribution. Your review can be
              updated later.
            </p>
            {projects
              .filter((project) => project.teamMembers?.length > 1)
              .map((project) => (
                <div
                  key={project._id}
                  className="flex flex-wrap items-center justify-between gap-2 py-3 border-t"
                >
                  <span>{project.title}</span>
                  <button
                    onClick={() => openDialog("peerReview", project)}
                    className="rounded-lg border px-3 py-1.5 text-sm"
                  >
                    Review teammate
                  </button>
                </div>
              ))}
          </section>
        )}
      {userRole === "Admin" && reports && (
        <section className="workspace-reports" aria-labelledby="workspace-reports-title">
          <header className="workspace-reports__header">
            <div><span>PROJECT OFFICE / OVERVIEW</span><h2 id="workspace-reports-title">Work at a glance</h2><p>Project, task, and supervision data across your workspace.</p></div>
            <button type="button" onClick={downloadReport}>Export CSV report</button>
          </header>
          <div className="workspace-reports__grid">
            {[
              ["Project status", reports.byStatus, "status"],
              ["Departments", reports.byDepartment, "count"],
              ["Supervisor load", reports.bySupervisor, "count"],
              ["Task completion", reports.byTaskStatus, "tasks"],
              ["Task workload", reports.taskWorkload, "count"],
              ["Project health", reports.projectHealth, "health"],
              ["Time logged", reports.taskHours, "hours"],
            ].map(([title, rows, kind]) => (
              <article className={`workspace-reports__card workspace-reports__card--${kind}`} key={title}>
                <header><span aria-hidden="true" /><h3>{title}</h3></header>
                {rows?.length ? <ul>{rows.map((row, i) => {
                  const label = row._id || row.supervisor || row.assignee || row.member || row.project || "Unassigned";
                  if (kind === "tasks") {
                    const percent = row.total ? Math.round((row.completed / row.total) * 100) : 0;
                    return <li className="workspace-reports__task-row" key={`${label}-${i}`}><div><span>{label}</span><strong>{row.completed}/{row.total}</strong></div><div className="workspace-reports__track" role="img" aria-label={`${label}: ${percent}% complete`}><i style={{ width: `${percent}%` }} /></div><small>{percent}% complete</small></li>;
                  }
                  const value = kind === "health" ? `${row.total || 0} · ${row.health || "No status"}` : kind === "hours" ? `${Number(row.hours || 0).toFixed(1)} h` : row.count ?? row.total ?? "—";
                  return <li key={`${label}-${i}`}><span>{label}</span><strong>{value}</strong></li>;
                })}</ul> : <div className="workspace-reports__empty"><span aria-hidden="true">—</span><p>{kind === "tasks" ? "No tasks have been added yet." : kind === "hours" ? "No task time has been logged yet." : kind === "health" ? "Project health data will appear as tasks are planned." : "No data to show yet."}</p></div>}
              </article>
            ))}
          </div>
        </section>
      )}      <section className="workspace-calendar p-5 bg-white border shadow-sm rounded-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="workspace-calendar__heading">
            <h2 className="text-xl font-semibold">Upcoming calendar</h2>
            <p className="text-sm text-slate-500">
              Project and administrative deadlines visible to your role.
            </p>
          </div>
          <label className="workspace-calendar__preference flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={emailPreference}
              onChange={toggleEmails}
            />
            Email me project updates
          </label>
        </div>
        <div className="grid gap-2 mt-3 sm:grid-cols-2 lg:grid-cols-3">
          {calendar
            .filter((event) => new Date(event.date) >= new Date())
            .slice(0, 12)
            .map((event, index) => (
              <article
                key={`${event.title}-${index}`}
                className="workspace-calendar__event p-3 rounded-lg bg-slate-50"
              >
                <small>{event.kind}</small>
                <p>{event.title}</p>
                <time dateTime={event.date}>
                  <span>{new Date(event.date).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}</span>
                  <span>{new Date(event.date).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}</span>
                </time>
              </article>
            ))}
          {calendar.length === 0 && (
            <p className="text-sm text-slate-500">No upcoming deadlines.</p>
          )}
        </div>
      </section>
      <section className="workspace-announcements grid gap-5 md:grid-cols-2">
        <div className="p-5 bg-white border shadow-sm rounded-2xl">
          <h2 className="text-xl font-semibold">Announcements</h2>
          <div className="mt-4 space-y-3">
            {announcements.map((item) => (
              <article key={item._id} className="p-3 rounded-lg bg-slate-50">
                <h3 className="font-semibold">{item.title}</h3>
                <p className="mt-1 text-sm whitespace-pre-wrap text-slate-600">
                  {item.message}
                </p>
                <small className="block mt-2 text-slate-400">
                  {item.createdBy?.name} ·{" "}
                  {new Date(item.createdAt).toLocaleString()}
                </small>
              </article>
            ))}
            {!announcements.length && (
              <p className="text-sm text-slate-500">No announcements yet.</p>
            )}
          </div>
        </div>
        {userRole === "Admin" && (
          <form
            onSubmit={createAnnouncement}
            className="p-5 space-y-3 bg-white border shadow-sm rounded-2xl"
          >
            <h2 className="text-xl font-semibold">Publish announcement</h2>
            <input
              required
              maxLength={160}
              className="w-full px-3 py-2 border rounded-lg"
              placeholder="Title"
              value={notice.title}
              onChange={(e) => setNotice({ ...notice, title: e.target.value })}
            />
            <textarea
              required
              maxLength={3000}
              rows={5}
              className="w-full px-3 py-2 border rounded-lg"
              placeholder="Message for students and teachers"
              value={notice.message}
              onChange={(e) =>
                setNotice({ ...notice, message: e.target.value })
              }
            />
            <button className="px-4 py-2 font-medium text-white bg-indigo-600 rounded-lg">
              Publish
            </button>
          </form>
        )}
      </section>
      <WorkspaceDialog open={Boolean(dialog)} {...(dialogConfig || {})} initialValues={dialog?.kind === "contribution" ? { hours: 1 } : dialog?.kind === "rubric" ? { score: 80 } : dialog?.kind === "peerReview" ? { score: 5 } : {}} busy={dialogBusy} error={dialogError} destructive={dialog?.kind === "completeMilestone"} onCancel={closeDialog} onSubmit={submitDialog} />
    </main>
  );
};
export default WorkspaceTools;
