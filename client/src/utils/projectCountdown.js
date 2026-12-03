const DAY_MS = 86400000;

export const getCountdown = (deadline, now = Date.now()) => {
  if (!deadline) return { label: "No deadline set", state: "none" };
  const date = new Date(deadline);
  if (Number.isNaN(date.getTime())) return { label: "No deadline set", state: "none" };
  const remaining = date.getTime() - now;
  if (remaining < 0) {
    const daysOverdue = Math.max(1, Math.ceil(Math.abs(remaining) / DAY_MS));
    return { label: `${daysOverdue} ${daysOverdue === 1 ? "day" : "days"} overdue`, state: "overdue" };
  }
  const daysLeft = Math.ceil(remaining / DAY_MS);
  if (daysLeft === 0) return { label: "Due today", state: "today" };
  if (daysLeft === 1) return { label: "1 day left", state: "soon" };
  return { label: `${daysLeft} days left`, state: daysLeft <= 7 ? "soon" : "upcoming" };
};
