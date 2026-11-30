import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useSelector } from "react-redux";
import { toast } from "react-toastify";
import { axiosInstance } from "../../lib/axios";
import "./GroupProjects.css";

const apiRoot = { Student: "/student", Teacher: "/teacher", Admin: "/admin" };

export default function GroupProjects({ role }) {
  const authUser = useSelector((state) => state.auth.authUser);
  const users = useSelector((state) => state.admin?.users || []);
  const [teams, setTeams] = useState([]);
  const [invitations, setInvitations] = useState([]);
  const [studentOptions, setStudentOptions] = useState([]);
  const [name, setName] = useState("");
  const [rollNo, setRollNo] = useState("");
  const [memberIds, setMemberIds] = useState([]);
  const [proposalForms, setProposalForms] = useState({});
  const [reviewForms, setReviewForms] = useState({});
  const [loading, setLoading] = useState(false);
  const root = apiRoot[role];

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await axiosInstance.get(root + "/groups");
      setTeams(response.data.data.teams || []);
      setInvitations(response.data.data.invitations || []);
      if (role === "Admin") {
        const usersResponse = await axiosInstance.get("/admin/users");
        setStudentOptions((usersResponse.data.data.users || []).filter((user) => user.role === "Student" && !user.team));
      } else if (role === "Teacher") {
        const studentsResponse = await axiosInstance.get("/teacher/students");
        setStudentOptions((studentsResponse.data.data.students || []).filter((student) => !student.team));
      }
    } catch (error) {
      toast.error(error.response?.data?.message || "Could not load groups");
    } finally {
      setLoading(false);
    }
  }, [root, role]);

  useEffect(() => { load(); }, [load]);

  const availableStudents = useMemo(() => role === "Student"
    ? users.filter((user) => user.role === "Student" && !user.team)
    : studentOptions, [role, studentOptions, users]);
  const teachers = useMemo(() => users.filter((user) => user.role === "Teacher"), [users]);
  const currentTeam = role === "Student" ? teams[0] : null;
  const canManage = (team) => role === "Admin" ||
    String(team.createdBy?._id || team.createdBy) === String(authUser?._id);
  const canEditProject = (team) => canManage(team) || (role === "Teacher" &&
    (String(team.project?.supervisor?._id || team.project?.supervisor) === String(authUser?._id) ||
      (team.members || []).some((member) =>
        String(member.supervisor?._id || member.supervisor) === String(authUser?._id))));

  const save = async (url, method, data) => {
    try {
      const response = await axiosInstance[method](url, data);
      toast.success(response.data.message || "Group updated");
      await load();
      return response.data;
    } catch (error) {
      toast.error(error.response?.data?.message || "Could not save group changes");
      return null;
    }
  };

  const createGroup = async (event) => {
    event.preventDefault();
    if (role !== "Student" && !memberIds.length) return toast.error("Select at least one student");
    const payload = role === "Student"
      ? { name }
      : { name, memberIds, leaderId: memberIds[0] };
    if (await save(root + "/groups", "post", payload)) {
      setName("");
      setMemberIds([]);
    }
  };

  const setFormValue = (team, key, value) => setProposalForms((current) => ({
    ...current,
    [team._id]: { ...current[team._id], [key]: value },
  }));

  const saveProject = async (event, team, resubmit = false) => {
    event.preventDefault();
    const form = proposalForms[team._id] || {};
    const isManager = role !== "Student";
    const payload = isManager
      ? {
          name: team.name,
          title: form.title,
          description: form.description,
          supervisorId: role === "Teacher" ? authUser?._id : (form.supervisorId || null),
          deadline: form.deadline || null,
          status: role === "Admin" ? form.status : undefined,
          remarks: form.remarks,
        }
      : { title: form.title, description: form.description };
    const url = isManager
      ? root + "/groups/" + team._id
      : "/student/groups/" + team._id + "/proposal";
    if (await save(url, isManager ? "patch" : "post", payload)) {
      setProposalForms((current) => ({ ...current, [team._id]: {} }));
      if (resubmit) toast.success("Updated proposal sent for review");
    }
  };

  const invite = async (event, team) => {
    event.preventDefault();
    if (!rollNo.trim()) return;
    const result = await save(root + "/groups/" + team._id + "/invites", "post", { rollNo });
    if (result) setRollNo("");
  };

  const selectLeader = (team, leaderId) =>
    save(root + "/groups/" + team._id + "/leader", "patch", { leaderId });

  const respondToInvite = (team, action) =>
    save("/student/groups/" + team._id + "/invites/respond", "patch", { action });

  const review = async (event, team, status) => {
    event.preventDefault();
    const result = await save(
      "/teacher/groups/projects/" + team.project._id + "/status",
      "patch",
      { status, remarks: reviewForms[team._id] || "" },
    );
    if (result) setReviewForms((current) => ({ ...current, [team._id]: "" }));
  };

  return (
    <main className="group-page">
      <header className="group-page__head">
        <div>
          <span className="group-eyebrow">{role === "Student" ? "COLLABORATION SPACE" : role === "Teacher" ? "SUPERVISION" : "DIRECTORY MANAGEMENT"}</span>
          <h1>{role === "Student" ? "Group projects" : role === "Teacher" ? "Team proposals" : "Project groups"}</h1>
          <p>{role === "Student"
            ? "Create a team, invite classmates by roll number, choose a leader, and submit one shared proposal."
            : role === "Teacher"
              ? "Create teams from your assigned students and review their shared proposals."
              : "Create groups, choose leaders, and assign or edit shared project proposals."}</p>
        </div>
      </header>

      {role === "Student" && invitations.map((team) => (
        <section className="group-invite" key={team._id}>
          <div><strong>{team.name} invited you</strong><span>Created by {team.createdBy?.name || "a student"}</span></div>
          <button type="button" onClick={() => respondToInvite(team, "accept")}>Accept</button>
          <button type="button" className="is-muted" onClick={() => respondToInvite(team, "decline")}>Decline</button>
        </section>
      ))}

      {(role !== "Student" || !currentTeam) && (
        <form className="group-create" onSubmit={createGroup}>
          <label>{role === "Student" ? "New group name" : "Group name"}<input required maxLength="100" value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Team Orion" /></label>
          {role !== "Student" && <label>Students
            <select multiple value={memberIds} onChange={(event) => setMemberIds(Array.from(event.target.selectedOptions, (option) => option.value))}>
              {availableStudents.map((student) => <option key={student._id} value={student._id}>{student.name} | {student.rollNo || "No roll number"}</option>)}
            </select>
            <small>Use Ctrl or Command to select multiple students.</small>
          </label>}
          <button type="submit">{role === "Student" ? "Create my group" : "Create group"}</button>
        </form>
      )}

      {loading && !teams.length && <p className="group-empty">Loading groups...</p>}
      {!loading && !teams.length && role !== "Admin" && <p className="group-empty">{role === "Student" ? "You are not in a group yet." : "No group projects are assigned to you yet."}</p>}

      <div className="group-list">
        {teams.map((team) => {
          const project = team.project;
          const form = proposalForms[team._id] || {};
          const leaderId = team.leader?._id || team.leader || "";
          const isLeader = String(leaderId) === String(authUser?._id);
          return (
            <article className="group-card" key={team._id}>
              <div className="group-card__top">
                <div><span className="group-eyebrow">{project ? "SHARED PROJECT" : "STUDENT GROUP"}</span><h2>{team.name}</h2></div>
                {project && <span className={"group-status group-status--" + project.status}>{project.status}</span>}
              </div>
              <div className="group-members">
                <strong>Members</strong>
                {(team.members || []).map((member) => <span key={member._id}>{member.name}{member.rollNo ? " | " + member.rollNo : ""}{String(leaderId) === String(member._id) ? " | Leader" : ""}</span>)}
              </div>

              {canManage(team) && <div className="group-actions">
                <form className="group-inline" onSubmit={(event) => invite(event, team)}>
                  <label>Invite by roll number<input value={rollNo} onChange={(event) => setRollNo(event.target.value.toUpperCase())} placeholder="e.g. 22CSE014" /></label>
                  <button type="submit">Send invite</button>
                </form>
                <label className="group-leader">Team leader
                  <select value={leaderId} onChange={(event) => selectLeader(team, event.target.value)}>
                    {(team.members || []).map((member) => <option key={member._id} value={member._id}>{member.name}{member.rollNo ? " | " + member.rollNo : ""}</option>)}
                  </select>
                </label>
              </div>}

              {project ? (
                <section className="group-project">
                  <h3>{project.title}</h3><p>{project.description}</p>
                  <div className="group-project__meta"><span>Supervisor: {project.supervisor?.name || "Not assigned"}</span><span>Proposal status: {project.status}</span></div>
                  {project.remarks && <p className="group-remarks">Review notes: {project.remarks}</p>}
                  {role === "Student" && <Link to="/student/upload-files">Open shared project files</Link>}
                  {role === "Student" && isLeader && project.status === "rejected" && <form className="group-project-form" onSubmit={(event) => saveProject(event, team, true)}>
                    <h4>Update proposal and resubmit</h4>
                    <label>Project title<input required maxLength="200" value={form.title ?? project.title} onChange={(event) => setFormValue(team, "title", event.target.value)} /></label>
                    <label>Project description<textarea required maxLength="2000" value={form.description ?? project.description} onChange={(event) => setFormValue(team, "description", event.target.value)} /></label>
                    <button type="submit">Resubmit for review</button>
                  </form>}

                  {canEditProject(team) && role !== "Student" && <form className="group-project-form" onSubmit={(event) => saveProject(event, team)}>
                    <h4>Edit group project</h4>
                    <label>Title<input required value={form.title ?? project.title} onChange={(event) => setFormValue(team, "title", event.target.value)} /></label>
                    <label>Description<textarea required value={form.description ?? project.description} onChange={(event) => setFormValue(team, "description", event.target.value)} /></label>
                    {role === "Admin" && <label>Supervisor<select value={form.supervisorId ?? project.supervisor?._id ?? ""} onChange={(event) => setFormValue(team, "supervisorId", event.target.value)}><option value="">Not assigned</option>{teachers.map((teacher) => <option key={teacher._id} value={teacher._id}>{teacher.name}</option>)}</select></label>}
                    <label>Deadline<input type="date" value={form.deadline ?? (project.deadline ? new Date(project.deadline).toISOString().slice(0, 10) : "")} onChange={(event) => setFormValue(team, "deadline", event.target.value)} /></label>
                    {role === "Admin" && <>
                      <label>Project status<select value={form.status ?? project.status} onChange={(event) => setFormValue(team, "status", event.target.value)}>{["pending", "approved", "rejected", "completed"].map((status) => <option key={status} value={status}>{status}</option>)}</select></label>
                      <label>Change notes<textarea value={form.remarks || ""} onChange={(event) => setFormValue(team, "remarks", event.target.value)} /></label>
                    </>}
                    <button type="submit">Save project assignment</button>
                  </form>}

                  {role === "Teacher" && project.status === "pending" && <form className="group-review" onSubmit={(event) => review(event, team, "rejected")}>
                    <label>Feedback / requested changes<textarea value={reviewForms[team._id] || ""} onChange={(event) => setReviewForms((current) => ({ ...current, [team._id]: event.target.value }))} placeholder="Required when requesting changes" /></label>
                    <div><button type="button" onClick={(event) => review(event, team, "approved")}>Approve proposal</button><button className="is-muted">Request changes</button></div>
                  </form>}
                </section>
              ) : (role !== "Student" || isLeader) && <form className="group-project-form" onSubmit={(event) => saveProject(event, team)}>
                <h3>{role === "Student" ? "Submit group proposal" : "Assign a project"}</h3>
                <label>Project title<input required maxLength="200" value={form.title || ""} onChange={(event) => setFormValue(team, "title", event.target.value)} /></label>
                <label>Project description<textarea required maxLength="2000" value={form.description || ""} onChange={(event) => setFormValue(team, "description", event.target.value)} /></label>
                {role === "Admin" && <label>Supervisor<select value={form.supervisorId || ""} onChange={(event) => setFormValue(team, "supervisorId", event.target.value)}><option value="">Not assigned</option>{teachers.map((teacher) => <option key={teacher._id} value={teacher._id}>{teacher.name}</option>)}</select></label>}
                <button type="submit">{role === "Student" ? "Send proposal for review" : "Assign project"}</button>
              </form>}
            </article>
          );
        })}
      </div>
    </main>
  );
}
