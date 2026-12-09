import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { Bell, CalendarDays, Check, ExternalLink, RefreshCw } from "lucide-react";
import { logout } from "../../store/slices/authSlice";
import { fetchStudentNotifications, markNotificationRead } from "../../store/slices/notificationSlice";
import "./Navbar.css";

const Navbar = ({ sidebarOpen, setSidebarOpen }) => {
  const [profileDropdownOpen, setProfileDropdownOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [currentTime, setCurrentTime] = useState(() => new Date());
  const { authUser } = useSelector((state) => state.auth);
  const notificationState = useSelector((state) => state.notification || {});
  const notifications = notificationState.list || [];
  const unreadCount = notificationState.unreadCount || 0;

  const dispatch = useDispatch();
  const navigate = useNavigate();

  useEffect(() => {
    const timer = window.setInterval(() => setCurrentTime(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const currentDateLabel = new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(currentTime);
  const currentTimeLabel = new Intl.DateTimeFormat(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  }).format(currentTime);

  const handleLogout = async () => {
    try {
      await dispatch(logout()).unwrap();
      navigate("/login", { replace: true });
    } catch {
      // The thunk displays the server error, so keep the current session view.
    }

    // dispatch(logout()).then(() => {
    //   navigate("/login");
    // });
  };

  const openNotifications = () => {
    setNotificationsOpen((current) => !current);
    if (!notificationsOpen && authUser?.role === "Student") dispatch(fetchStudentNotifications());
  };

  const getInitials = (name) => {
    return (
      name
        ?.split(" ")
        .map((n) => n[0])
        .join("")
        .toUpperCase() || "U"
    );
  };

  return (
    <nav className="app-navbar bg-white shadow-sm border-b border-slate-200 fixed w-full top-0 z-30">
      <div className="app-navbar__inner px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between h-16">
          {/* Left side */}
          <div className="flex items-center">
            {/* Sidebar toggle */}
            <button
              onClick={() => setSidebarOpen(!sidebarOpen)}
              className="app-navbar__toggle p-2 rounded-lg text-slate-600 hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              aria-label={sidebarOpen ? "Close sidebar" : "Open sidebar"}
            >
              <svg
                className="w-5 h-5"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                {sidebarOpen ? (
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M6 18L18 6M6 6l12 12"
                  />
                ) : (
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M4 6h16M4 12h16M4 18h16"
                  />
                )}
              </svg>
            </button>

            {/* Logo and title */}
            <div className="app-navbar__brand flex items-center ml-4">
              <div className="flex-shrink-0 flex items-center">
                <div className="app-navbar__brand-mark w-8 h-8 bg-blue-500 rounded-lg flex items-center justify-center">
                  <svg
                    className="w-5 h-5 text-white"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.746 0 3.332.477 4.5 1.253v13C19.832 18.477 18.246 18 16.5 18c-1.746 0-3.332.477-4.5 1.253"
                    />
                  </svg>
                </div>
                <div className="app-navbar__brand-copy ml-3 hidden sm:block">
                  <h1 className="text-lg font-semibold text-slate-800">
                    Final Year Project Management System
                  </h1>
                  <span className="app-navbar__brand-subtitle">Academic workspace</span>
                </div>
              </div>
            </div>
          </div>

          {/* Right side */}
          <div className="app-navbar__actions flex items-center space-x-4">
            {authUser?.role === "Student" && <div className="app-navbar__notification-wrap"><button type="button" className="app-navbar__notification-button" onClick={openNotifications} aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ""}`} aria-expanded={notificationsOpen}><Bell size={18} />{unreadCount > 0 && <span>{unreadCount > 99 ? "99+" : unreadCount}</span>}</button>{notificationsOpen && <section className="app-navbar__notification-popover" aria-label="Recent notifications"><header><strong>Recent updates</strong><button type="button" onClick={() => { setNotificationsOpen(false); navigate("/student/notifications"); }}>View all</button></header>{notificationState.error ? <p role="alert">{notificationState.error} <button type="button" onClick={() => dispatch(fetchStudentNotifications())}><RefreshCw size={12} /> Retry</button></p> : notifications.length ? notifications.slice(0, 5).map((item) => <button className="app-navbar__notification-item" type="button" key={item._id} onClick={() => { setNotificationsOpen(false); if (!item.isRead) dispatch(markNotificationRead(item._id)); const destination = item.link?.startsWith("/") && !item.link.startsWith("//") ? item.link : item.type === "meeting" ? "/student/meetings" : item.type === "feedback" ? "/student/feedback" : item.type === "deadline" ? "/student/workspace" : item.type === "approval" || item.type === "rejection" ? "/student" : "/student/notifications"; navigate(destination); }}><span className={item.isRead ? "" : "is-unread"}><small>{item.type || "update"}</small><strong>{item.message}</strong></span>{item.isRead ? <Check size={14} /> : <ExternalLink size={14} />}</button>) : <p>No updates yet. New project and supervisor notes will appear here.</p>}</section>}</div>}
            <div className="app-navbar__datetime" aria-label={`Current date and time: ${currentDateLabel}, ${currentTimeLabel}`}>
              <span className="app-navbar__datetime-icon"><CalendarDays aria-hidden="true" /></span>
              <span className="app-navbar__datetime-copy"><strong>{currentDateLabel}</strong><small>{currentTimeLabel}</small></span>
            </div>
            {/* Profile dropdown */}
            <div className="relative">
              <button
                onClick={() => setProfileDropdownOpen(!profileDropdownOpen)}
                className="app-navbar__profile-trigger flex items-center space-x-3 p-2 rounded-lg hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <div className="app-navbar__avatar w-8 h-8 bg-blue-500 rounded-full flex items-center justify-center">
                  <span className="text-sm font-medium text-white">
                    {getInitials(authUser?.name)}
                  </span>
                </div>
                <div className="app-navbar__profile-copy hidden sm:block">
                  <p className="text-sm font-medium text-slate-800">
                    {authUser?.name}
                  </p>
                  <p className="app-navbar__role text-xs text-slate-500 capitalize">
                    {authUser?.role}
                  </p>
                </div>
                <svg
                  className={`app-navbar__chevron w-4 h-4 text-slate-600 ${profileDropdownOpen ? "is-open" : ""}`}
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M19 9l-7 7-7-7"
                  />
                </svg>
              </button>

              {/* Profile dropdown menu */}
              {profileDropdownOpen && (
                <div className="app-navbar__profile-menu absolute right-0 mt-2 w-48 bg-white rounded-lg shadow-lg border border-slate-200 z-50">
                  <div className="p-2">
                    <div className="px-3 py-2 border-b border-slate-200">
                      <p className="text-sm font-medium text-slate-800">
                        {authUser?.name}
                      </p>
                      <p className="text-xs text-slate-500">
                        {authUser?.email}
                      </p>
                      <p className="text-xs text-blue-600 capitalize font-medium mt-1">
                        {authUser?.role}
                      </p>
                    </div>
                    <button
                      onClick={handleLogout}
                      className="app-navbar__logout w-full text-left px-3 py-2 text-sm text-red-600 hover:bg-red-50 rounded-md mt-2"
                    >
                      Sign out
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Click outside handlers */}
      {(profileDropdownOpen || notificationsOpen) && (
        <div
          className="fixed inset-0 z-40"
          onClick={() => {
            setProfileDropdownOpen(false);
            setNotificationsOpen(false);
          }}
        />
      )}
    </nav>
  );
};

export default Navbar;
