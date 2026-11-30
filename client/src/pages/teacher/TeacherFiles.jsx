import { useEffect, useMemo, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { toast } from "react-toastify";
import { Archive, ArrowDownToLine, BookOpen, CalendarDays, CircleHelp, Eye, FileArchive, FileCode2, FileImage, FileText, GraduationCap, RefreshCw, Search, Sheet, UsersRound } from "lucide-react";
import { axiosInstance } from "../../lib/axios";
import { fetchTeacherFiles } from "../../store/slices/teacherSlice";
import "./TeacherFiles.css";

const initials = (name = "Student") => name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
const formatDate = (value) => {
  if (!value || Number.isNaN(new Date(value).getTime())) return "Date unavailable";
  return new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" }).format(new Date(value));
};
const extensionOf = (fileName = "") => fileName.split(".").pop()?.toLowerCase() || "file";
const categoryOf = (file) => {
  const extension = extensionOf(file.originalName);
  if (["zip", "rar", "7z", "tar", "gz"].includes(extension)) return "archive";
  if (["jpg", "jpeg", "png", "gif", "webp", "svg"].includes(extension) || file.fileType?.startsWith("image/")) return "image";
  if (["js", "jsx", "ts", "tsx", "html", "css", "json", "py", "java", "c", "cpp"].includes(extension)) return "code";
  if (["xls", "xlsx", "csv"].includes(extension)) return "data";
  return "document";
};
const fileIcons = { archive: FileArchive, image: FileImage, code: FileCode2, data: Sheet, document: FileText };
const previewExtensions = new Set(["pdf", "png", "jpg", "jpeg", "gif", "webp", "bmp", "txt", "csv"]);
const EMPTY_FILES = [];

export default function TeacherFiles() {
  const dispatch = useDispatch();
  const teacherState = useSelector((state) => state.teacher || {});
  const files = Array.isArray(teacherState.files) ? teacherState.files : EMPTY_FILES;
  const { filesLoading, filesError } = teacherState;
  const [query, setQuery] = useState("");
  const [project, setProject] = useState("all");
  const [category, setCategory] = useState("all");
  const [downloadingId, setDownloadingId] = useState(null);
  const [viewingId, setViewingId] = useState(null);

  useEffect(() => { dispatch(fetchTeacherFiles()); }, [dispatch]);

  const projects = useMemo(() => {
    const unique = new Map();
    files.forEach((file) => unique.set(file.projectId, { id: file.projectId, title: file.projectTitle || "Untitled project", student: file.student?.name || "Student" }));
    return [...unique.values()].sort((a, b) => a.title.localeCompare(b.title));
  }, [files]);
  const filteredFiles = useMemo(() => {
    const term = query.trim().toLowerCase();
    return files.filter((file) => {
      const matchesQuery = !term || [file.originalName, file.projectTitle, file.student?.name, file.student?.department]
        .some((value) => String(value || "").toLowerCase().includes(term));
      return matchesQuery && (project === "all" || file.projectId === project) && (category === "all" || categoryOf(file) === category);
    });
  }, [files, query, project, category]);
  const studentCount = new Set(files.map((file) => file.student?._id).filter(Boolean)).size;
  const latestUpload = files[0]?.uploadedAt;

  const downloadFile = async (file) => {
    const fileKey = `${file.projectId}:${file._id}`;
    setDownloadingId(fileKey);
    try {
      const response = await axiosInstance.get(`/teacher/projects/${encodeURIComponent(file.projectId)}/files/${encodeURIComponent(file._id)}/download`, { responseType: "blob" });
      const objectUrl = URL.createObjectURL(response.data);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = file.originalName || "project-file";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    } catch (error) {
      const message = error.response?.data?.message || "This file could not be downloaded.";
      toast.error(message);
    } finally {
      setDownloadingId(null);
    }
  };

  const viewFile = async (file) => {
    const fileKey = `${file.projectId}:${file._id}`;
    const previewWindow = window.open("about:blank", "_blank");
    if (!previewWindow) {
      toast.error("Allow pop-ups to open the file preview.");
      return;
    }
    previewWindow.opener = null;
    setViewingId(fileKey);
    try {
      const response = await axiosInstance.get(`/teacher/projects/${encodeURIComponent(file.projectId)}/files/${encodeURIComponent(file._id)}/view`, { responseType: "blob" });
      const blob = new Blob([response.data], { type: response.headers["content-type"] || file.fileType || "application/octet-stream" });
      const objectUrl = URL.createObjectURL(blob);
      previewWindow.location.replace(objectUrl);
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);
    } catch (error) {
      previewWindow.close();
      const message = error.response?.data?.message || "This file could not be previewed.";
      toast.error(message);
    } finally {
      setViewingId(null);
    }
  };

  const clearFilters = () => { setQuery(""); setProject("all"); setCategory("all"); };

  return <main className="teacher-files">
    <div className="teacher-files__ambient" aria-hidden="true"><i /><i /><span /></div>
    <div className="teacher-files__inner">
      <header className="teacher-files__masthead"><span><BookOpen size={15} /> FACULTY FIELDNOTES <i /> PROJECT LIBRARY</span><small>YOUR WORKSPACE / 04</small></header>
      <section className="teacher-files__intro"><div><span className="teacher-files__kicker"><Archive size={13} /> SHARED WORK, READY TO REVIEW</span><h1>Project<br /><em>library.</em></h1><p>Files shared by your assigned students, gathered with their project details for easy review.</p></div><div className="teacher-files__seal" aria-hidden="true"><FileText size={27} /><span>STUDENT<br />MATERIALS</span><i /></div></section>

      <section className="teacher-files__metrics" aria-label="File library overview"><article><span><FileText size={17} /></span><div><small>SHARED FILES</small><strong>{filesLoading && !files.length ? "—" : files.length}</strong></div></article><article><span><BookOpen size={17} /></span><div><small>PROJECTS WITH FILES</small><strong>{projects.length}</strong></div></article><article><span><UsersRound size={17} /></span><div><small>CONTRIBUTING STUDENTS</small><strong>{studentCount}</strong></div></article><article><span><CalendarDays size={17} /></span><div><small>LATEST UPLOAD</small><strong>{latestUpload ? formatDate(latestUpload) : "—"}</strong></div></article></section>

      <section className="teacher-files__library" aria-label="Student project files"><header className="teacher-files__section-head"><div><span className="teacher-files__kicker">THE SHARED SHELF</span><h2>Student materials</h2></div><button type="button" className="teacher-files__refresh" onClick={() => dispatch(fetchTeacherFiles())} disabled={filesLoading}><RefreshCw size={14} className={filesLoading ? "is-spinning" : ""} /> Refresh</button></header>
        <div className="teacher-files__filters"><label className="teacher-files__search"><Search size={16} /><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search files, projects, or students" /></label><label className="teacher-files__select"><span className="sr-only">Filter by project</span><select value={project} onChange={(event) => setProject(event.target.value)}><option value="all">Every project</option>{projects.map((item) => <option value={item.id} key={item.id}>{item.title} · {item.student}</option>)}</select></label><label className="teacher-files__select"><span className="sr-only">Filter by file type</span><select value={category} onChange={(event) => setCategory(event.target.value)}><option value="all">Every file type</option><option value="document">Documents</option><option value="image">Images</option><option value="archive">Archives</option><option value="code">Code</option><option value="data">Data sheets</option></select></label>{(query || project !== "all" || category !== "all") && <button type="button" className="teacher-files__clear" onClick={clearFilters}>Clear filters</button>}</div>
        <div className="teacher-files__results"><span>{filteredFiles.length} {filteredFiles.length === 1 ? "file" : "files"}</span><span>Only your assigned students’ materials are shown</span></div>

        {filesLoading && !files.length ? <div className="teacher-files__state" role="status"><span className="teacher-files__spinner" />Loading student files…</div>
          : filesError && !files.length ? <div className="teacher-files__state teacher-files__state--error" role="alert"><CircleHelp size={20} /><strong>Project files could not be loaded</strong><p>{filesError}</p><button type="button" onClick={() => dispatch(fetchTeacherFiles())}>Try again</button></div>
            : !filteredFiles.length ? <div className="teacher-files__state"><span className="teacher-files__empty-icon"><Archive size={21} /></span><strong>{files.length ? "No files match these filters" : "The project shelf is empty"}</strong><p>{files.length ? "Try another search or clear a filter." : "When your assigned students upload project files, they will appear here."}</p>{files.length > 0 && <button type="button" onClick={clearFilters}>Clear filters</button>}</div>
              : <div className="teacher-files__list">{filteredFiles.map((file) => {
                const FileIcon = fileIcons[categoryOf(file)] || FileText;
                const id = `${file.projectId}:${file._id}`;
                const canPreview = previewExtensions.has(extensionOf(file.originalName));
                return <article className="teacher-file" key={id}><span className="teacher-file__icon"><FileIcon size={19} /></span><div className="teacher-file__main"><div className="teacher-file__name-line"><strong title={file.originalName}>{file.originalName}</strong><span className="teacher-file__extension">{extensionOf(file.originalName)}</span><span className="teacher-file__extension">{String(file.category || "other").toUpperCase()} · v{file.version || 1}</span></div><div className="teacher-file__meta"><span className="teacher-file__student"><span className="teacher-file__avatar">{initials(file.student?.name)}</span><span><strong>{file.student?.name || "Student"}</strong><small>{file.uploadedBy?.name ? "Uploaded by " + file.uploadedBy.name + (file.uploadedBy.rollNo ? " � " + file.uploadedBy.rollNo : "") : file.student?.department || "Department not listed"}</small></span></span><span className="teacher-file__project"><BookOpen size={13} />{file.projectTitle || "Untitled project"}</span><time dateTime={file.uploadedAt || undefined}><CalendarDays size={13} />{formatDate(file.uploadedAt)}</time></div></div><div className="teacher-file__actions">{canPreview && <button className="teacher-file__view" type="button" onClick={() => viewFile(file)} disabled={viewingId === id} aria-label={`View ${file.originalName}`} title="View file">{viewingId === id ? <span className="teacher-files__spinner" /> : <Eye size={16} />}<span>{viewingId === id ? "Opening" : "View"}</span></button>}<button className="teacher-file__download" type="button" onClick={() => downloadFile(file)} disabled={downloadingId === id} aria-label={`Download ${file.originalName}`} title="Download file">{downloadingId === id ? <span className="teacher-files__spinner" /> : <ArrowDownToLine size={17} />}<span>{downloadingId === id ? "Preparing" : "Download"}</span></button></div></article>;
              })}</div>}
        {filesError && files.length > 0 && <div className="teacher-files__inline-error" role="alert">Could not refresh the library: {filesError}<button type="button" onClick={() => dispatch(fetchTeacherFiles())}>Retry</button></div>}
      </section>

      <footer className="teacher-files__footer"><span>PROJECT HUB <i /> FACULTY FIELDNOTES</span><span>EVERY DRAFT IS A STEP FORWARD <GraduationCap size={13} /></span></footer>
    </div>
  </main>;
}
