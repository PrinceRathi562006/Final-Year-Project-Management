import { useCallback, useEffect, useState } from "react";
import { axiosInstance } from "../lib/axios";
import "./ProjectWorkspaceExtras.css";

const messageOf = (error, fallback) => error.response?.data?.message || fallback;

export function GithubPanel({ projectId, initialUrl = "", canEdit = false }) {
  const [url, setUrl] = useState(initialUrl);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState("");
  const [fileLimit, setFileLimit] = useState(200);
  const [commitPage, setCommitPage] = useState(1);
  const [visibleCommitCount, setVisibleCommitCount] = useState(10);
  const load = useCallback(async () => {
    setBusy(true); setError("");
    try { const next = (await axiosInstance.get(`/workspace/projects/${projectId}/github`)).data.data; setData({ ...next, commits: [...next.commits].sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0)) }); setCommitPage(1); setVisibleCommitCount(10); setFileLimit(200); }
    catch (requestError) { setError(messageOf(requestError, "Repository data could not be loaded.")); }
    finally { setBusy(false); }
  }, [projectId]);
  useEffect(() => { setUrl(initialUrl); setData(null); if (initialUrl) load(); }, [projectId, initialUrl, load]);
  const save = async (event) => {
    event.preventDefault(); setBusy(true); setError("");
    try { const response = await axiosInstance.put(`/workspace/projects/${projectId}/github`, { url }); setUrl(response.data.data.githubRepoUrl); await load(); }
    catch (requestError) { setError(messageOf(requestError, "Repository could not be linked.")); setBusy(false); }
  };
  const loadMoreCommits = async () => {
    if (visibleCommitCount < data.commits.length) {
      setVisibleCommitCount((count) => count + 10);
      return;
    }
    if (!data.hasMoreCommits) return;
    setBusy(true); setError("");
    try {
      const nextPage = commitPage + 1;
      const older = (await axiosInstance.get(`/workspace/projects/${projectId}/github?page=${nextPage}`)).data.data;
      setData((current) => ({ ...current, commits: [...current.commits, ...older.commits].sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0)), hasMoreCommits: older.hasMoreCommits }));
      setCommitPage(nextPage);
      setVisibleCommitCount((count) => count + 10);
    } catch (requestError) { setError(messageOf(requestError, "Older commits could not be loaded.")); }
    finally { setBusy(false); }
  };
  return <section className="ptx">
    <h4>Public GitHub repository</h4>
    <p>Link a public repository to browse its recent commits and tracked files.</p>
    {canEdit ? <form className="ptx__form" onSubmit={save}><input aria-label="GitHub repository URL" type="url" required value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://github.com/owner/repository" /><button disabled={busy}>{busy ? "Loading…" : "Link repository"}</button></form> : <p>Ask a project student to add or update the repository link.</p>}
    {error && <p className="ptx__error" role="alert">{error}</p>}
    {data && <>
      <div className="ptx__repo"><div><a href={data.repository.url} target="_blank" rel="noreferrer">{data.repository.name}</a><p>{data.repository.description || "No repository description"}</p></div><span>{data.repository.stars} stars</span></div>
      <div className="ptx__commits-heading"><h5>Commit history</h5><span>Showing {Math.min(visibleCommitCount, data.commits.length)} of {data.commits.length}{data.hasMoreCommits ? "+" : ""}</span><a href={`${data.repository.url}/commits/${encodeURIComponent(data.repository.defaultBranch)}`} target="_blank" rel="noreferrer">View on GitHub ↗</a></div>
      {data.commits.length ? <ol className="ptx__commits">{data.commits.slice(0, visibleCommitCount).map((commit) => <li key={commit.sha}><span className="ptx__commit-dot" aria-hidden="true" /><article><div className="ptx__commit-top"><a href={commit.url} target="_blank" rel="noreferrer">{commit.message}</a><a className="ptx__commit-sha" href={commit.url} target="_blank" rel="noreferrer" aria-label={`Open commit ${commit.sha.slice(0, 7)}`}>{commit.sha.slice(0, 7)}</a></div><div className="ptx__commit-meta"><span className="ptx__commit-author"><i aria-hidden="true">{commit.author.slice(0, 1).toUpperCase()}</i>{commit.author}</span><time dateTime={commit.date || undefined}>{commit.date ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(commit.date)) : "Date unknown"}</time></div></article></li>)}</ol> : <p className="ptx__note">This repository has no commits yet.</p>}
      {(visibleCommitCount < data.commits.length || data.hasMoreCommits) && <button className="ptx__older-commits" type="button" disabled={busy} onClick={loadMoreCommits}>{busy ? "Loading…" : visibleCommitCount < data.commits.length ? "Show older commits" : "Load older commits"}</button>}
      <h5>Repository files <small>({data.files.length}{data.truncated ? "+" : ""})</small></h5>
      <input className="ptx__filter" value={filter} onChange={(event) => { setFilter(event.target.value); setFileLimit(200); }} placeholder="Filter file paths" aria-label="Filter repository files" />
      <ul className="ptx__files">{data.files.filter((file) => file.path.toLowerCase().includes(filter.toLowerCase())).slice(0, fileLimit).map((file) => <li key={file.path}><a href={file.url} target="_blank" rel="noreferrer">{file.path}</a><small>{file.size ? `${Math.ceil(file.size / 1024)} KB` : ""}</small></li>)}</ul>
      {data.files.filter((file) => file.path.toLowerCase().includes(filter.toLowerCase())).length > fileLimit && <button type="button" onClick={() => setFileLimit((limit) => limit + 200)}>Show more files</button>}
      {data.truncated && <p className="ptx__note">GitHub truncated this repository tree; only the returned files are shown.</p>}
    </>}
  </section>;
}

export function AssistantPanel({ projectId, onAddTasks }) {
  const [action, setAction] = useState("summarize");
  const [goal, setGoal] = useState("");
  const [advice, setAdvice] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (event) => {
    event.preventDefault(); setBusy(true); setError(""); setAdvice(null);
    try { setAdvice((await axiosInstance.post(`/workspace/projects/${projectId}/assistant`, { action, goal })).data.data); }
    catch (requestError) { setError(messageOf(requestError, "The assistant could not respond.")); }
    finally { setBusy(false); }
  };
  return <section className="ptx">
    <h4>AI project assistant</h4>
    <p>Get draft advice from the project description and current task list. Review suggestions before adding them.</p>
    <form className="ptx__assistant-form" onSubmit={run}>
      <label>What should the assistant do?<select value={action} onChange={(event) => setAction(event.target.value)}><option value="summarize">Summarize progress</option><option value="plan">Generate a project plan</option><option value="breakdown">Break a goal into tasks</option><option value="overdue">Review overdue work</option><option value="priorities">Suggest priorities</option></select></label>
      <label>Goal or context<textarea value={goal} onChange={(event) => setGoal(event.target.value)} maxLength={1200} rows={3} placeholder="Optional: describe a goal or add context" /></label>
      <button disabled={busy}>{busy ? "Thinking…" : "Ask assistant"}</button>
    </form>
    {error && <p className="ptx__error" role="alert">{error}</p>}
    {advice && <div className="ptx__advice"><h5>Summary</h5><p>{advice.summary}</p>{advice.suggestions.length > 0 && <><h5>Suggestions</h5><ul>{advice.suggestions.map((item, index) => <li key={index}>{item}</li>)}</ul></>}{advice.tasks.length > 0 && <><h5>Suggested tasks</h5><ul className="ptx__list">{advice.tasks.map((task, index) => <li key={`${task.title}-${index}`}><strong>{task.title}</strong><small>{task.priority}{task.dueDate ? ` · due ${task.dueDate}` : ""}</small>{task.description && <p>{task.description}</p>}</li>)}</ul><button type="button" disabled={busy} onClick={() => onAddTasks(advice.tasks)}>Add suggested tasks</button></>}</div>}
  </section>;
}

export function ChatPanel({ projectId }) {
  const [messages, setMessages] = useState([]);
  const [files, setFiles] = useState([]);
  const [body, setBody] = useState("");
  const [attachments, setAttachments] = useState([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(async () => {
    try { const response = await axiosInstance.get(`/workspace/projects/${projectId}/chat`); setMessages(response.data.data.messages); setFiles(response.data.data.files); }
    catch (requestError) { setError(messageOf(requestError, "Project chat could not be loaded.")); }
  }, [projectId]);
  useEffect(() => { refresh(); const timer = window.setInterval(refresh, 12000); return () => window.clearInterval(timer); }, [projectId, refresh]);
  const send = async (event) => {
    event.preventDefault(); if (!body.trim()) return; setBusy(true); setError("");
    try { await axiosInstance.post(`/workspace/projects/${projectId}/chat`, { body, attachments }); setBody(""); setAttachments([]); await refresh(); }
    catch (requestError) { setError(messageOf(requestError, "Message could not be sent.")); }
    finally { setBusy(false); }
  };
  const fileNames = (ids) => (ids || []).map((id) => files.find((file) => String(file._id) === String(id))?.originalName).filter(Boolean);
  return <section className="ptx">
    <h4>Team chat</h4><p>Project messages refresh automatically every 12 seconds. Use @firstName to mention a teammate.</p>
    {error && <p className="ptx__error" role="alert">{error}</p>}
    <div className="ptx__chat" aria-live="polite">{messages.map((message) => <article key={message._id}><header><strong>{message.author?.name || "Project member"}</strong><time>{new Date(message.createdAt).toLocaleString()}</time></header><p>{message.body}</p>{fileNames(message.attachments).map((name) => <small key={name}>Attached: {name}</small>)}</article>)}{!messages.length && <p>No messages yet. Start the project conversation.</p>}</div>
    <form className="ptx__chat-form" onSubmit={send}><textarea value={body} onChange={(event) => setBody(event.target.value)} maxLength={1500} required rows={2} placeholder="Write a message…" /><label>Attach project files<select multiple value={attachments} onChange={(event) => setAttachments([...event.target.selectedOptions].map((option) => option.value))}>{files.map((file) => <option key={file._id} value={file._id}>{file.originalName}</option>)}</select></label><button disabled={busy || !body.trim()}>{busy ? "Sending…" : "Send message"}</button></form>
  </section>;
}
