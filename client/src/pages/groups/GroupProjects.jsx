import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useSelector } from "react-redux";
import { toast } from "react-toastify";
import { axiosInstance } from "../../lib/axios";
import ProjectCountdown from "../../components/ProjectCountdown";
import "./GroupProjects.css";

const apiRoot = { Student: "/student", Teacher: "/teacher", Admin: "/admin" };

export default function GroupProjects({ role }) {
  const authUser = useSelector((state) => state.auth.authUser);
  const users = useSelector((state) => state.admin?.users || []);
  const [teams, setTeams] = useState([]);
  const [invitations, setInvitations] = useState([]);
  const [studentOptions, setStudentOptions] = useState([]);
  const [supervisorOptions, setSupervisorOptions] = useState([]);
  const [categories, setCategories] = useState([]);
  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [categoryEdits, setCategoryEdits] = useState({});
  const [subcategory, setSubcategory] = useState("");
  const [subcategoryEdits, setSubcategoryEdits] = useState({});
  const [projectTitle, setProjectTitle] = useState("");
  const [projectDescription, setProjectDescription] = useState("");
  const [projectSupervisorId, setProjectSupervisorId] = useState("");
  const [projectDeadline, setProjectDeadline] = useState("");
  const [rollNo, setRollNo] = useState("");
  const [inviteRollNos, setInviteRollNos] = useState("");
  const [memberIds, setMemberIds] = useState([]);
  const [leaderId, setLeaderId] = useState("");
  const [studentSearch, setStudentSearch] = useState("");
  const [groupSearch, setGroupSearch] = useState("");
  const [proposalForms, setProposalForms] = useState({});
  const [reviewForms, setReviewForms] = useState({});
  const [groupReviewForms, setGroupReviewForms] = useState({});
  const [resubmitNames, setResubmitNames] = useState({});
  const [loading, setLoading] = useState(false);
  const root = apiRoot[role];

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await axiosInstance.get(root + "/groups");
      setTeams(response.data.data.teams || []);
      setInvitations(response.data.data.invitations || []);
      if (role !== "Student") {
        const categoryResponse = await axiosInstance.get(root + "/group-categories");
        setCategories(categoryResponse.data.data.categories || []);
      }
      if (role === "Admin") {
        const usersResponse = await axiosInstance.get("/admin/users");
        const allUsers = usersResponse.data.data.users || [];
        setStudentOptions(allUsers.filter((user) => user.role === "Student"));
        setSupervisorOptions(allUsers.filter((user) => user.role === "Teacher"));
      } else if (role === "Teacher") {
        const studentsResponse = await axiosInstance.get("/teacher/students");
        setStudentOptions(studentsResponse.data.data.students || []);
      } else {
        const supervisorsResponse = await axiosInstance.get("/student/fetch-supervisors");
        setSupervisorOptions(supervisorsResponse.data.data.supervisors || []);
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
    String(team.createdBy?._id || team.createdBy) === String(authUser?._id) ||
    (role === "Student" && (team.members || []).some((member) => String(member._id || member) === String(authUser?._id))) ||
    (role === "Teacher" && (String(team.project?.supervisor?._id || team.project?.supervisor || "") === String(authUser?._id) || (team.members || []).some((member) => String(member.supervisor?._id || member.supervisor) === String(authUser?._id))));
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
    if (Boolean(projectTitle.trim()) !== Boolean(projectDescription.trim())) return toast.error("Add both the project title and description, or leave both blank.");
    const payload = role === "Student"
      ? { name, category, inviteRollNos: inviteRollNos.split(/[\s,;]+/).map((value) => value.trim()).filter(Boolean), ...(projectTitle.trim() ? { title: projectTitle.trim(), description: projectDescription.trim(), supervisorId: projectSupervisorId || null } : {}) }
      : { name, category, subcategory, memberIds, leaderId, ...(projectTitle.trim() ? { title: projectTitle.trim(), description: projectDescription.trim(), supervisorId: projectSupervisorId || null, deadline: projectDeadline || null } : {}) };
    if (await save(root + "/groups", "post", payload)) {
      setName("");
      setCategory("");
      setSubcategory("");
      setProjectTitle("");
      setProjectDescription("");
      setProjectSupervisorId("");
      setProjectDeadline("");
      setMemberIds([]);
      setLeaderId("");
      setStudentSearch("");
      setInviteRollNos("");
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

  const reviewGroup = (team, status) => save(root + "/groups/" + team._id + "/review", "patch", {
    status,
    remarks: groupReviewForms[team._id] || "",
  });

  const selectableStudents = useMemo(() => {
    const query = studentSearch.trim().toLowerCase();
    return availableStudents.filter((student) => {
      const isSelected = memberIds.includes(student._id);
      const isAvailable = !student.team || isSelected;
      const matchesQuery = !query || [student.name, student.email, student.rollNo, student.department]
        .some((value) => String(value || "").toLowerCase().includes(query));
      return isAvailable && matchesQuery;
    });
  }, [availableStudents, memberIds, studentSearch]);

  const visibleTeams = useMemo(() => {
    const query = groupSearch.trim().toLowerCase();
    if (!query) return teams;
    return teams.filter((team) => [team.name, team.category?.name, team.project?.title, team.leader?.name,
      ...(team.members || []).flatMap((member) => [member.name, member.email, member.rollNo])]
      .some((value) => String(value || "").toLowerCase().includes(query)));
  }, [groupSearch, teams]);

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
          <div className="group-create__intro"><span className="group-eyebrow">BUILD A COLLABORATIVE TEAM</span><h2>{role === "Student" ? "Start your group" : "Create a project group"}</h2><p>Add students, choose a leader, and keep team details together in one shared workspace.</p></div>
          <div className="group-create__fields">
            <label>Group name<input required maxLength="100" value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Team Orion" /></label>
            {role !== "Student" && <label>Category<select value={category} onChange={(event) => { setCategory(event.target.value); setSubcategory(""); }}><option value="">No category</option>{categories.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}</select></label>}
            {role !== "Student" && categories.find((item) => item._id === category)?.subcategories?.length > 0 && <label>Subcategory<select required value={subcategory} onChange={(event) => setSubcategory(event.target.value)}><option value="">Choose a subcategory</option>{categories.find((item) => item._id === category).subcategories.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}</select></label>}
            {role === "Student" && <label>Invite classmates now<textarea maxLength="400" value={inviteRollNos} onChange={(event) => setInviteRollNos(event.target.value)} placeholder="Enter roll numbers separated by commas or spaces" /></label>}
            {role !== "Student" && <label>Search students<input type="search" value={studentSearch} onChange={(event) => setStudentSearch(event.target.value)} placeholder="Name, roll number, email, or department" /></label>}
          </div>
          {role !== "Student" && <>
            <div className="group-picker__summary"><strong>Choose members</strong><span>{memberIds.length} selected · {selectableStudents.length} available</span></div>
            <div className="group-picker" role="group" aria-label="Available students">
              {selectableStudents.length ? selectableStudents.map((student) => {
                const selected = memberIds.includes(student._id);
                return <label className={`group-student-option ${selected ? "is-selected" : ""}`} key={student._id}>
                  <input type="checkbox" checked={selected} onChange={() => {
                    setMemberIds((current) => selected ? current.filter((id) => id !== student._id) : [...current, student._id]);
                    setLeaderId((current) => selected && current === student._id ? "" : current || student._id);
                  }} />
                  <span className="group-avatar">{student.name?.charAt(0)?.toUpperCase() || "S"}</span>
                  <span className="group-student-option__identity"><strong>{student.name}</strong><small>{student.rollNo || "Roll number not set"} · {student.department || "Department not set"}</small></span>
                  {student.team && <span className="group-option-team">In a group</span>}
                </label>;
              }) : <p className="group-picker__empty">No available students match this search.</p>}
            </div>
            {memberIds.length > 0 && <div className="group-create__leader"><label>Team leader<select required value={leaderId} onChange={(event) => setLeaderId(event.target.value)}><option value="" disabled>Select a leader</option>{availableStudents.filter((student) => memberIds.includes(student._id)).map((student) => <option key={student._id} value={student._id}>{student.name}{student.rollNo ? ` · ${student.rollNo}` : ""}</option>)}</select></label><p>The leader can submit and update the shared proposal.</p></div>}
          </>}
          <details className="group-create__project"><summary>Add project proposal details <span>Optional</span></summary><div className="group-create__project-fields"><label>Project title<input maxLength="200" value={projectTitle} onChange={(event) => setProjectTitle(event.target.value)} placeholder="A clear working title" /></label><label>Project description<textarea maxLength="2000" value={projectDescription} onChange={(event) => setProjectDescription(event.target.value)} placeholder="Describe the idea and what the team plans to build." /></label>{role !== "Teacher" && <label>Supervisor<select value={projectSupervisorId} onChange={(event) => setProjectSupervisorId(event.target.value)}><option value="">{role === "Student" ? "Choose later" : "Not assigned"}</option>{supervisorOptions.map((teacher) => <option key={teacher._id} value={teacher._id}>{teacher.name}{teacher.department ? ` · ${teacher.department}` : ""}</option>)}</select></label>}{role !== "Student" && <label>Project deadline<input type="date" value={projectDeadline} onChange={(event) => setProjectDeadline(event.target.value)} /></label>}<p>Enter both title and description to create the project proposal together with this group. It will be saved as pending review.</p></div></details>
          <div className="group-create__footer"><span>{role === "Student" ? "Invitees can accept after the group is approved. You can invite more classmates later." : "Students already in another group cannot be selected."}</span><button type="submit" disabled={loading || (role !== "Student" && (!memberIds.length || !leaderId))}>{role === "Student" ? "Create my group" : "Create group"}</button></div>
        </form>
      )}

      {teams.length > 0 && <div className="group-toolbar"><div><span className="group-eyebrow">TEAM DIRECTORY</span><h2>{role === "Student" ? "Your group" : "Project groups"}</h2></div><label className="group-search"><span className="sr-only">Search groups and members</span><input type="search" value={groupSearch} onChange={(event) => setGroupSearch(event.target.value)} placeholder="Search groups, projects, or members" /></label></div>}

      {loading && !teams.length && <p className="group-empty">Loading groups...</p>}
      {!loading && !teams.length && role !== "Admin" && <p className="group-empty">{role === "Student" ? "You are not in a group yet." : "No group projects are assigned to you yet."}</p>}

      <div className="group-list">
        {visibleTeams.map((team) => {
          const project = team.project;
          const form = proposalForms[team._id] || {};
          const leaderId = team.leader?._id || team.leader || "";
          const isLeader = String(leaderId) === String(authUser?._id);
          return (
            <article className="group-card" key={team._id}>
              <div className="group-card__top">
                <div><span className="group-eyebrow">{project ? "SHARED PROJECT" : "STUDENT GROUP"}</span><h2>{team.name}</h2>{(team.category?.name || (role !== "Student" && canManage(team))) && <div className="group-category">{canManage(team) && role !== "Student" ? <><label>Category<select value={categoryEdits[team._id] ?? team.category?._id ?? ""} onChange={(event) => { setCategoryEdits((current) => ({ ...current, [team._id]: event.target.value })); setSubcategoryEdits((current) => ({ ...current, [team._id]: "" })); }}><option value="">No category</option>{categories.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}</select></label>{categories.find((item) => item._id === (categoryEdits[team._id] ?? team.category?._id))?.subcategories?.length > 0 && <label>Subcategory<select required value={subcategoryEdits[team._id] ?? team.subcategory?._id ?? ""} onChange={(event) => setSubcategoryEdits((current) => ({ ...current, [team._id]: event.target.value }))}><option value="">Choose a subcategory</option>{categories.find((item) => item._id === (categoryEdits[team._id] ?? team.category?._id)).subcategories.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}</select></label>}<button type="button" onClick={() => save(root + "/groups/" + team._id, "patch", { category: categoryEdits[team._id] ?? team.category?._id ?? "", subcategory: subcategoryEdits[team._id] ?? team.subcategory?._id ?? "" })}>Save category</button></> : <span>{team.subcategory?.name ? `${team.category?.name} · ${team.subcategory.name}` : team.category?.name}</span>}</div>}</div>
                <div className="group-card__badges"><span className={"group-status group-status--" + (team.status || "approved")}>Group · {team.status || "approved"}</span>{project && <span className={"group-status group-status--" + project.status}>Project · {project.status}</span>}</div>
              </div>
              <div className="group-members">
                <div className="group-members__heading"><div><strong>Team members</strong><span>{(team.members || []).length} {(team.members || []).length === 1 ? "student" : "students"}</span></div></div>
                <div className="group-member-grid">{(team.members || []).map((member) => {
                  const isMemberLeader = String(leaderId) === String(member._id);
                  return <article className={`group-member ${isMemberLeader ? "is-leader" : ""}`} key={member._id}>
                    <span className="group-avatar">{member.name?.charAt(0)?.toUpperCase() || "S"}</span>
                    <div className="group-member__details"><div className="group-member__name"><strong>{member.name || "Student"}</strong>{isMemberLeader && <span className="group-leader-badge" title="Selected team leader"><span aria-hidden="true">★</span> Team leader</span>}</div>
                      <span>{member.rollNo || "Roll number not set"}</span><a href={member.email ? `mailto:${member.email}` : undefined}>{member.email || "Email not set"}</a>
                      <small>{member.department || "Department not set"} · {member.supervisor?.name || "Supervisor not assigned"}</small>
                    </div>
                  </article>;
                })}</div>
              </div>

              {role !== "Student" && (team.status || "approved") === "pending" && <form className="group-review group-review--team" onSubmit={(event) => { event.preventDefault(); reviewGroup(team, "rejected"); }}><label>Group approval notes<textarea value={groupReviewForms[team._id] || ""} onChange={(event) => setGroupReviewForms((current) => ({ ...current, [team._id]: event.target.value }))} placeholder="Required if you request changes" /></label><div><button type="button" onClick={() => reviewGroup(team, "approved")}>Approve group</button><button className="is-muted" type="submit">Reject group</button></div></form>}
              {(team.status || "approved") === "rejected" && <p className="group-remarks"><strong>Group changes requested:</strong> {team.remarks || "Please contact your supervisor."}</p>}
              {role === "Student" && team.status === "rejected" && canManage(team) && <form className="group-inline group-resubmit" onSubmit={(event) => { event.preventDefault(); save("/student/groups/" + team._id + "/resubmit", "patch", { name: resubmitNames[team._id] ?? team.name }); }}><label>Group name<input required maxLength="100" value={resubmitNames[team._id] ?? team.name} onChange={(event) => setResubmitNames((current) => ({ ...current, [team._id]: event.target.value }))} /></label><button type="submit">Resubmit group</button></form>}

              {canManage(team) && ((team.status || "approved") !== "rejected" || role !== "Student") && <div className="group-actions">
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
                  <h3>{project.title}</h3><ProjectCountdown deadline={project.deadline} /><p>{project.description}</p>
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

                  {role === "Teacher" && (team.status || "approved") === "approved" && project.status === "pending" && <form className="group-review" onSubmit={(event) => review(event, team, "rejected")}>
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
