import { useEffect, useMemo, useState } from "react";
import { axiosInstance } from "../lib/axios";
import "./ProjectTaskBoard.css";
import { AssistantPanel, ChatPanel, GithubPanel } from "./ProjectWorkspaceExtras";
import WorkspaceDialog from "../components/WorkspaceDialog";

const columns = [
  ["todo", "To do"],
  ["in_progress", "In progress"],
  ["review", "In review"],
  ["done", "Done"],
];
const priorities = ["low", "medium", "high", "urgent"];
const errorMessage = (error, fallback) => error.response?.data?.message || fallback;

function ProjectTimeline({ project, tasks, milestones }) {
  const items = [
    ...tasks.filter((task) => task.dueDate).map((task) => ({ id: task._id, title: task.title, start: task.createdAt || project.createdAt, end: task.dueDate, status: task.status, kind: "Task" })),
    ...milestones.map((item) => ({ id: item._id, title: item.title, start: item.createdAt || project.createdAt, end: item.dueDate, status: item.status, kind: "Milestone" })),
  ].filter((item) => item.start && item.end).sort((a, b) => new Date(a.start) - new Date(b.start));
  if (!items.length) return <p className="ptb__empty">Add due dates to tasks or milestones to build this timeline.</p>;
  const starts = items.map((item) => new Date(item.start).getTime());
  const ends = items.map((item) => new Date(item.end).getTime());
  const min = Math.min(...starts);
  const max = Math.max(...ends, min + 86400000);
  const duration = max - min;
  return <div className="ptb__timeline">{items.map((item) => {
    const left = Math.max(0, ((new Date(item.start).getTime() - min) / duration) * 100);
    const width = Math.max(2, ((new Date(item.end).getTime() - new Date(item.start).getTime()) / duration) * 100);
    return <div className="ptb__timeline-row" key={`${item.kind}-${item.id}`}><div><small>{item.kind}</small><strong>{item.title}</strong></div><div className="ptb__track"><span className={`ptb__bar ptb__bar--${item.status}`} style={{ left: `${left}%`, width: `${Math.min(width, 100 - left)}%` }} title={`${item.title}: ${new Date(item.start).toLocaleDateString()} – ${new Date(item.end).toLocaleDateString()}`} /></div><time>{new Date(item.end).toLocaleDateString()}</time></div>;
  })}</div>;
}

export default function ProjectTaskBoard({ project, initialTasks = [], milestones = [], initialWorkspace = {}, canEditGithub = false, onRefresh }) {
  const [tasks, setTasks] = useState(initialTasks);
  const [workspaceData, setWorkspaceData] = useState(initialWorkspace);
  useEffect(() => setWorkspaceData(initialWorkspace), [initialWorkspace]);
  const [formOpen, setFormOpen] = useState(false);
  const [view, setView] = useState("board");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [taskToDelete, setTaskToDelete] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [form, setForm] = useState({ title: "", description: "", priority: "medium", dueDate: "", assignee: "", recurring: "none", subtasks: "" });

  useEffect(() => setTasks(initialTasks), [initialTasks]);

  const people = useMemo(() => {
    const members = [project.student, ...(project.teamMembers || [])].filter(Boolean);
    return [...new Map(members.map((member) => [String(member._id || member), member])).values()];
  }, [project.student, project.teamMembers]);

  const refresh = async () => {
    const response = await axiosInstance.get(`/workspace/projects/${project._id}`);
    setTasks(response.data.data.tasks || []);
    setWorkspaceData(response.data.data);
    onRefresh?.(response.data.data);
  };

  const createTask = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await axiosInstance.post(`/workspace/projects/${project._id}/tasks`, {
        ...form,
        assignee: form.assignee || null,
        dueDate: form.dueDate || null,
        subtasks: form.subtasks.split("\n").map((value) => value.trim()).filter(Boolean),
      });
      setForm({ title: "", description: "", priority: "medium", dueDate: "", assignee: "", recurring: "none", subtasks: "" });
      setFormOpen(false);
      await refresh();
    } catch (requestError) {
      setError(errorMessage(requestError, "Task could not be created."));
    } finally {
      setBusy(false);
    }
  };

  const patchTask = async (taskId, changes) => {
    setError("");
    try {
      await axiosInstance.patch(`/workspace/projects/${project._id}/tasks/${taskId}`, changes);
      await refresh();
    } catch (requestError) {
      setError(errorMessage(requestError, "Task could not be updated."));
    }
  };

  const addComment = async (event, taskId) => {
    event.preventDefault();
    const formElement = event.currentTarget;
    const body = new FormData(formElement).get("body");
    if (!body?.trim()) return;
    try {
      await axiosInstance.post(`/workspace/projects/${project._id}/tasks/${taskId}/comments`, { body });
      formElement.reset();
      await refresh();
    } catch (requestError) {
      setError(errorMessage(requestError, "Comment could not be added."));
    }
  };

  const addSubtask = async (event, taskId) => {
    event.preventDefault();
    const formElement = event.currentTarget;
    const title = new FormData(formElement).get("title");
    if (!title?.trim()) return;
    try {
      await axiosInstance.post(`/workspace/projects/${project._id}/tasks/${taskId}/subtasks`, { title });
      formElement.reset();
      await refresh();
    } catch (requestError) {
      setError(errorMessage(requestError, "Subtask could not be added."));
    }
  };

  const logTime = async (event, taskId) => {
    event.preventDefault();
    const formElement = event.currentTarget;
    const values = new FormData(formElement);
    try {
      await axiosInstance.post(`/workspace/projects/${project._id}/tasks/${taskId}/time`, { hours: Number(values.get("hours")), note: values.get("note") });
      formElement.reset();
      await refresh();
    } catch (requestError) {
      setError(errorMessage(requestError, "Time could not be logged."));
    }
  };

  const addSuggestedTasks = async (suggested) => {
    try {
      for (const task of suggested) await axiosInstance.post(`/workspace/projects/${project._id}/tasks`, { title: task.title, description: task.description, priority: task.priority, dueDate: task.dueDate || null });
      await refresh();
    } catch (requestError) { setError(errorMessage(requestError, "Suggested tasks could not be added.")); }
  };

  const removeTask = async (task) => {
    setDeleteError("");
    setTaskToDelete(task);
  };

  const confirmDeleteTask = async () => {
    if (!taskToDelete) return;
    setDeleteBusy(true);
    setDeleteError("");
    try {
      await axiosInstance.delete(`/workspace/projects/${project._id}/tasks/${taskToDelete._id}`);
      setTaskToDelete(null);
      await refresh();
    } catch (requestError) {
      setDeleteError(errorMessage(requestError, "Task could not be deleted."));
    } finally {
      setDeleteBusy(false);
    }
  };

  return <section className="ptb">
    <header className="ptb__head">
      <div><span>PROJECT PLAN</span><h3>Task board</h3><p>Assign work, set dates, and keep decisions with the task.</p></div>
      <div className="ptb__head-actions"><div role="group" aria-label="Project view"><button type="button" aria-pressed={view === "board"} onClick={() => setView("board")}>Board</button><button type="button" aria-pressed={view === "timeline"} onClick={() => setView("timeline")}>Timeline</button><button type="button" aria-pressed={view === "chat"} onClick={() => setView("chat")}>Chat</button><button type="button" aria-pressed={view === "github"} onClick={() => setView("github")}>GitHub</button><button type="button" aria-pressed={view === "assistant"} onClick={() => setView("assistant")}>AI assistant</button></div>{view === "board" && <button type="button" onClick={() => setFormOpen((value) => !value)}>{formOpen ? "Close" : "+ Add task"}</button>}</div>
    </header>
    {error && <p className="ptb__error" role="alert">{error}</p>}
    {formOpen && <form className="ptb__form" onSubmit={createTask}>
      <label>Task title<input required maxLength={160} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="e.g. Draft the system architecture" /></label>
      <label>Description<textarea maxLength={2000} rows={2} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="What needs to be done?" /></label>
      <div className="ptb__form-grid">
        <label>Priority<select value={form.priority} onChange={(event) => setForm({ ...form, priority: event.target.value })}>{priorities.map((priority) => <option key={priority}>{priority}</option>)}</select></label>
        <label>Due date<input type="date" value={form.dueDate} onChange={(event) => setForm({ ...form, dueDate: event.target.value })} /></label>
        <label>Assignee<select value={form.assignee} onChange={(event) => setForm({ ...form, assignee: event.target.value })}><option value="">Unassigned</option>{people.map((person) => <option key={person._id} value={person._id}>{person.name || "Project member"}</option>)}</select></label>
        <label>Repeat<select value={form.recurring} onChange={(event) => setForm({ ...form, recurring: event.target.value })}><option value="none">No recurrence</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option></select></label>
      </div>
      <label>Subtasks <small>One per line</small><textarea rows={2} value={form.subtasks} onChange={(event) => setForm({ ...form, subtasks: event.target.value })} placeholder={"Collect requirements\nReview with the team"} /></label>
      <button type="submit" disabled={busy}>{busy ? "Saving…" : "Create task"}</button>
    </form>}
    {view === "chat" ? <ChatPanel projectId={project._id} /> : view === "github" ? <GithubPanel projectId={project._id} initialUrl={workspaceData.githubRepoUrl} canEdit={canEditGithub} /> : view === "assistant" ? <AssistantPanel projectId={project._id} onAddTasks={addSuggestedTasks} /> : view === "timeline" ? <ProjectTimeline project={project} tasks={tasks} milestones={milestones} /> : <div className="ptb__columns">{columns.map(([status, label]) => {
      const visible = tasks.filter((task) => task.status === status);
      return <section className="ptb__column" key={status} aria-label={label} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); const taskId = event.dataTransfer.getData("text/task-id"); if (taskId) patchTask(taskId, { status }); }}>
        <header><h4>{label}</h4><span>{visible.length}</span></header>
        {visible.map((task) => <article className="ptb__task" key={task._id} draggable onDragStart={(event) => event.dataTransfer.setData("text/task-id", task._id)}>
          <div className="ptb__task-title"><strong>{task.title}</strong><button type="button" aria-label={`Delete ${task.title}`} onClick={() => removeTask(task)}>×</button></div>
          {task.description && <p className="ptb__description">{task.description}</p>}
          <div className="ptb__chips"><span className={`ptb__priority ptb__priority--${task.priority}`}>{task.priority}</span>{task.dueDate && <time className={new Date(task.dueDate) < new Date() && task.status !== "done" ? "is-overdue" : ""}>{new Date(task.dueDate).toLocaleDateString()}</time>}{task.recurring !== "none" && <span>? {task.recurring}</span>}</div>
          <div className="ptb__controls"><select aria-label={`Status for ${task.title}`} value={task.status} onChange={(event) => patchTask(task._id, { status: event.target.value })}>{columns.map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select><select aria-label={`Assignee for ${task.title}`} value={task.assignee?._id || ""} onChange={(event) => patchTask(task._id, { assignee: event.target.value || null })}><option value="">Unassigned</option>{people.map((person) => <option key={person._id} value={person._id}>{person.name || "Project member"}</option>)}</select></div>
          <label className="ptb__dependency">Depends on<select multiple aria-label={`Dependencies for ${task.title}`} value={(task.dependsOn || []).map(String)} onChange={(event) => patchTask(task._id, { dependsOn: [...event.target.selectedOptions].map((option) => option.value) })}>{tasks.filter((other) => other._id !== task._id).map((other) => <option key={other._id} value={other._id}>{other.title}</option>)}</select></label>
          {(workspaceData.files || []).length > 0 && <label className="ptb__dependency">Task files<select multiple aria-label={`Files attached to ${task.title}`} value={(task.attachments || []).map(String)} onChange={(event) => patchTask(task._id, { attachments: [...event.target.selectedOptions].map((option) => option.value) })}>{workspaceData.files.map((file) => <option key={file._id} value={file._id}>{file.originalName}</option>)}</select></label>}
          {(task.attachments || []).length > 0 && <p className="ptb__comment">Files attached: {(task.attachments || []).map((id) => workspaceData.files?.find((file) => String(file._id) === String(id))?.originalName).filter(Boolean).join(", ")}</p>}
          {task.subtasks?.length > 0 && <ul className="ptb__subtasks">{task.subtasks.map((subtask) => <li key={subtask._id}><label><input type="checkbox" checked={subtask.completed} onChange={(event) => axiosInstance.patch(`/workspace/projects/${project._id}/tasks/${task._id}/subtasks/${subtask._id}`, { completed: event.target.checked }).then(refresh).catch((requestError) => setError(errorMessage(requestError, "Subtask could not be updated.")))} />{subtask.title}</label></li>)}</ul>}
          <details className="ptb__details"><summary>{task.comments?.length || 0} comments · {task.subtasks?.length || 0} subtasks · {(task.timeEntries || []).reduce((sum, entry) => sum + entry.hours, 0)}h</summary>
            {task.comments?.map((comment) => <p className="ptb__comment" key={comment._id}><strong>{comment.author?.name || "Member"}</strong> {comment.body}</p>)}
            <form className="ptb__inline-form" onSubmit={(event) => addComment(event, task._id)}><input name="body" required maxLength={1000} placeholder="Comment · @firstName to mention" /><button type="submit">Post</button></form>
            <form className="ptb__inline-form" onSubmit={(event) => addSubtask(event, task._id)}><input name="title" required maxLength={160} placeholder="Add a subtask" /><button type="submit">Add</button></form>
            <form className="ptb__inline-form" onSubmit={(event) => logTime(event, task._id)}><input name="hours" required type="number" min="0.1" max="24" step="0.1" placeholder="Hours" /><input name="note" maxLength={500} placeholder="Time note" /><button type="submit">Log time</button></form>
          </details>
        </article>)}
        {!visible.length && <p className="ptb__empty">Nothing here yet</p>}
      </section>;
    })}</div>}
    <WorkspaceDialog open={Boolean(taskToDelete)} eyebrow={project.title} title="Delete this task?" description={`“${taskToDelete?.title || "This task"}” and its task details will be removed from the project.`} submitLabel="Delete task" destructive busy={deleteBusy} error={deleteError} onCancel={() => { if (!deleteBusy) setTaskToDelete(null); }} onSubmit={confirmDeleteTask} />
  </section>;
}
