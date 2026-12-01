import { useEffect, useState } from "react";
import { axiosInstance } from "../lib/axios";

const WorkspaceTools = ({ userRole }) => {
  const [projects, setProjects] = useState([]);
  const [announcements, setAnnouncements] = useState([]);
  const [reports, setReports] = useState(null);
  const [details, setDetails] = useState({});
  const [calendar, setCalendar] = useState([]);
  const [emailPreference, setEmailPreference] = useState(true);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("");
  const [yearFilter, setYearFilter] = useState("");
  const [supervisorFilter, setSupervisorFilter] = useState("");
  const [notice, setNotice] = useState({ title: "", message: "" });
  const [error, setError] = useState("");
  const load = async (search = "") => {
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
            limit: 50,
          },
        }),
        axiosInstance.get("/workspace/announcements"),
        axiosInstance.get("/workspace/calendar"),
        axiosInstance.get("/workspace/preferences"),
      ]);
      setProjects(archive.data.data.projects);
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
  // Load once per role; search/filter submissions refresh the data explicitly.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    load();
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
  const addMilestone = async (project) => {
    const title = window.prompt(`Milestone for ${project.title}:`);
    if (!title?.trim()) return;
    const dueDate = window.prompt("Due date (YYYY-MM-DD):");
    if (!dueDate) return;
    try {
      await axiosInstance.post(
        `/workspace/projects/${project._id}/milestones`,
        { title, dueDate },
      );
      await load(query);
    } catch (err) {
      setError(err.response?.data?.message || "Milestone could not be added.");
    }
  };
  const logContribution = async (project) => {
    const description = window.prompt("What did you work on?");
    if (!description?.trim()) return;
    const hours = Number(window.prompt("Hours spent:", "1") || 0);
    try {
      await axiosInstance.post(
        `/workspace/projects/${project._id}/contributions`,
        { description, hours },
      );
      await load(query);
    } catch (err) {
      setError(
        err.response?.data?.message || "Contribution could not be logged.",
      );
    }
  };
  const scoreRubric = async (project) => {
    const criterion = window.prompt("Assessment criterion:");
    if (!criterion?.trim()) return;
    const score = Number(window.prompt("Score (0–100):", "80"));
    try {
      await axiosInstance.post(`/workspace/projects/${project._id}/rubric`, {
        criterion,
        score,
      });
      await load(query);
    } catch (err) {
      setError(
        err.response?.data?.message || "Rubric score could not be saved.",
      );
    }
  };
  const completeMilestone = async (project, milestone) => {
    try {
      await axiosInstance.patch(
        `/workspace/projects/${project._id}/milestones/${milestone._id}`,
        { status: "completed" },
      );
      await load(query);
    } catch (err) {
      setError(
        err.response?.data?.message || "Milestone could not be updated.",
      );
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
  const reviewPeer = async (project) => {
    const team = (project.teamMembers || []).filter(
      (member) => member._id !== project.student?._id,
    );
    const reviewee = window.prompt(
      `Teammate ID to review:\n${team.map((member) => `${member.name}: ${member._id}`).join("\n")}`,
    );
    if (!reviewee) return;
    const score = Number(window.prompt("Contribution score (1–5):", "5"));
    const comment = window.prompt("Comment (optional):", "") || "";
    try {
      await axiosInstance.post(
        `/workspace/projects/${project._id}/peer-reviews`,
        { reviewee, score, comment },
      );
      await load(query);
    } catch (err) {
      setError(
        err.response?.data?.message || "Peer review could not be saved.",
      );
    }
  };
  const downloadReport = () => {
    if (!reports) return;
    const rows = [
      ["Report", "Category", "Count"],
      ...Object.entries(reports).flatMap(([group, values]) =>
        values.map((item) => [
          group,
          item._id || item.supervisor || "Unassigned",
          item.count,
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
  return (
    <main className="max-w-6xl p-6 mx-auto space-y-8 text-slate-800">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[.2em] text-indigo-600">
            ProjectHub workspace
          </p>
          <h1 className="mt-2 text-3xl font-bold">
            Project planning & archive
          </h1>
          <p className="mt-2 text-slate-500">
            Milestones, activity, contribution logs, assessment and
            announcements.
          </p>
        </div>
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
      <section className="p-5 bg-white border shadow-sm rounded-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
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
              load(query);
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
        <div className="grid gap-3">
          {projects.map((project) => {
            const data = details[project._id];
            return (
              <article key={project._id} className="p-4 border rounded-xl">
                <div className="flex flex-wrap justify-between gap-2">
                  <div>
                    <h3 className="font-semibold">{project.title}</h3>
                    <p className="mt-1 text-sm text-slate-500">
                      {project.student?.name} ·{" "}
                      {project.student?.department || "Department not set"} ·{" "}
                      {project.status}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={() => addMilestone(project)}
                      className="rounded-lg border px-3 py-1.5 text-sm"
                    >
                      Add milestone
                    </button>
                    {userRole === "Student" && (
                      <button
                        onClick={() => logContribution(project)}
                        className="rounded-lg border px-3 py-1.5 text-sm"
                      >
                        Log contribution
                      </button>
                    )}
                    {userRole !== "Student" && (
                      <button
                        onClick={() => scoreRubric(project)}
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
                {data && (
                  <div className="grid gap-4 pt-4 mt-4 border-t md:grid-cols-2">
                    <div>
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
                                    completeMilestone(project, item)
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
                    <div>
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
                    <div>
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
                    <div>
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
                    onClick={() => reviewPeer(project)}
                    className="rounded-lg border px-3 py-1.5 text-sm"
                  >
                    Review teammate
                  </button>
                </div>
              ))}
          </section>
        )}
      {userRole === "Admin" && reports && (
        <section className="space-y-3">
          <div className="flex justify-end">
            <button
              onClick={downloadReport}
              className="px-4 py-2 text-sm bg-white border rounded-lg"
            >
              Export CSV report
            </button>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {[
              ["Project status", reports.byStatus],
              ["Departments", reports.byDepartment],
              ["Supervisor load", reports.bySupervisor],
            ].map(([title, rows]) => (
              <article
                key={title}
                className="p-5 bg-white border shadow-sm rounded-2xl"
              >
                <h2 className="font-semibold">{title}</h2>
                <ul className="mt-3 space-y-2 text-sm">
                  {rows?.map((row, i) => (
                    <li key={i} className="flex justify-between gap-2">
                      <span>{row._id || row.supervisor || "Unassigned"}</span>
                      <strong>{row.count}</strong>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </section>
      )}
      <section className="p-5 bg-white border shadow-sm rounded-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold">Upcoming calendar</h2>
            <p className="text-sm text-slate-500">
              Project and administrative deadlines visible to your role.
            </p>
          </div>
          <label className="flex items-center gap-2 text-sm">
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
                className="p-3 rounded-lg bg-slate-50"
              >
                <small className="text-indigo-600">{event.kind}</small>
                <p className="font-medium">{event.title}</p>
                <time className="text-sm text-slate-500">
                  {new Date(event.date).toLocaleString()}
                </time>
              </article>
            ))}
          {calendar.length === 0 && (
            <p className="text-sm text-slate-500">No upcoming deadlines.</p>
          )}
        </div>
      </section>
      <section className="grid gap-5 md:grid-cols-2">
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
    </main>
  );
};
export default WorkspaceTools;
