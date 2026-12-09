import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { ArrowLeft, ArrowUpRight, Bell, Check, CircleHelp, LoaderCircle, RefreshCw } from "lucide-react";
import { fetchStudentNotifications, markAllNotificationsRead, markNotificationRead } from "../../store/slices/notificationSlice";
import "./NotificationsPage.css";

const typeLabels = {
  approval: "Project update",
  rejection: "Project update",
  feedback: "Supervisor feedback",
  deadline: "Deadline reminder",
  meeting: "Meeting",
  request: "Request update",
  system: "Workspace update",
  general: "Notification",
};

function formatDate(value) {
  if (!value) return "Recently";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Recently";
  return new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }).format(date);
}

function getInternalLink(link) {
  return typeof link === "string" && link.startsWith("/") && !link.startsWith("//") ? link : null;
}

export default function NotificationsPage() {
  const dispatch = useDispatch();
  const { list = [], unreadCount = 0, loading, error } = useSelector((state) => state.notification || {});
  const [filter, setFilter] = useState("all");
  const filtered = filter === "unread" ? list.filter((item) => !item.isRead) : filter === "deadlines" ? list.filter((item) => item.type === "deadline") : filter === "meetings" ? list.filter((item) => item.type === "meeting") : list;

  useEffect(() => {
    dispatch(fetchStudentNotifications());
  }, [dispatch]);

  return (
    <main className="student-notifications">
      <div className="student-notifications__inner">
        <header className="student-notifications__masthead"><span><Bell size={15} /> STUDENT FIELDNOTES <i /> WORKSPACE UPDATES</span><small>YOUR WORKSPACE / 05</small></header>
        <section className="student-notifications__intro">
          <span className="student-notifications__kicker"><Bell size={13} /> KEEP IN THE LOOP</span>
          <h1>Notes from your<br /><em>project desk.</em></h1>
          <p>Updates about your project and supervisor are gathered here so you can pick up the thread when you’re ready.</p>
        </section>
        <section className="student-notifications__panel" aria-labelledby="student-notifications-title">
          <header><div><span>RECENT ACTIVITY</span><h2 id="student-notifications-title">Notifications</h2></div><div className="student-notifications__header-actions"><small>{unreadCount} UNREAD</small>{unreadCount > 0 && <button type="button" onClick={() => dispatch(markAllNotificationsRead())}>Mark all read</button>}</div></header>
          <div className="student-notifications__filters" role="group" aria-label="Filter notifications">{[["all", "All updates"], ["unread", "Unread"], ["meetings", "Meetings"], ["deadlines", "Deadlines"]].map(([value, label]) => <button type="button" key={value} aria-pressed={filter === value} onClick={() => setFilter(value)}>{label}{value === "unread" && <span>{unreadCount}</span>}</button>)}</div>
          {loading && <div className="student-notifications__state" role="status"><LoaderCircle className="student-notifications__spin" size={17} /> Loading notifications…</div>}
          {!loading && error && <div className="student-notifications__error" role="alert"><CircleHelp size={17} /><span>{error}</span><button type="button" onClick={() => dispatch(fetchStudentNotifications())}><RefreshCw size={13} /> Try again</button></div>}
          {!loading && !error && list.length === 0 && <div className="student-notifications__empty"><span><Check size={20} /></span><h3>You’re all caught up.</h3><p>New project and supervisor updates will appear here.</p></div>}
          {!loading && !error && filtered.length === 0 && list.length > 0 && <div className="student-notifications__empty"><span><Check size={20} /></span><h3>No updates in this view.</h3><p>Choose another filter to browse your notifications.</p></div>}
          {!loading && !error && filtered.length > 0 && <ul>{filtered.map((notification) => {
            const content = <><span className={`student-notifications__icon student-notifications__icon--${notification.priority || "low"}`}><Bell size={15} /></span><span className="student-notifications__copy"><small>{typeLabels[notification.type] || "Notification"}</small><strong>{notification.message}</strong><time dateTime={notification.createdAt || undefined}>{formatDate(notification.createdAt)}</time></span><ArrowUpRight className="student-notifications__arrow" size={15} /></>;
            const destination = getInternalLink(notification.link) || (notification.type === "meeting" ? "/student/meetings" : notification.type === "feedback" ? "/student/feedback" : notification.type === "deadline" ? "/student/workspace" : notification.type === "approval" || notification.type === "rejection" ? "/student" : null);
            return <li className={notification.isRead ? "is-read" : "is-unread"} key={notification._id}><div className="student-notifications__row">{destination ? <Link to={destination} onClick={() => !notification.isRead && dispatch(markNotificationRead(notification._id))}>{content}</Link> : <div>{content}</div>}{!notification.isRead && <button className="student-notifications__mark-read" type="button" onClick={() => dispatch(markNotificationRead(notification._id))} aria-label="Mark notification as read">Mark read</button>}</div></li>;
          })}</ul>}
        </section>
        <footer className="student-notifications__footer"><Link to="/student"><ArrowLeft size={14} /> Back to project desk</Link><Link to="/student/feedback">Supervisor feedback <ArrowUpRight size={13} /></Link></footer>
      </div>
    </main>
  );
}
