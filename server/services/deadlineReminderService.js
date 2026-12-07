const cron = require("node-cron");
const Deadline = require("../models/deadline");
const Notification = require("../models/notification");
const Project = require("../models/project");
const User = require("../models/User");

const REMINDER_TIMEZONE = process.env.REMINDER_TIMEZONE || "Asia/Kolkata";

const partsInTimezone = (date, timeZone) => Object.fromEntries(
  new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "numeric", day: "numeric" })
    .formatToParts(date).filter((part) => part.type !== "literal").map((part) => [part.type, Number(part.value)]),
);

const zonedMidnight = (year, month, day, timeZone) => {
  const targetWallTime = Date.UTC(year, month - 1, day);
  let guess = targetWallTime;
  const formatter = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric", hourCycle: "h23" });
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const parts = Object.fromEntries(formatter.formatToParts(new Date(guess)).filter((part) => part.type !== "literal").map((part) => [part.type, Number(part.value)]));
    const observedWallTime = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
    guess += targetWallTime - observedWallTime;
  }
  return new Date(guess);
};

const reminderMessage = (title, days) => `Reminder: ${title} is due in ${days} day${days === 1 ? "" : "s"}.`;

async function sendDeadlineReminders(now = new Date(), timeZone = REMINDER_TIMEZONE) {
  const studentsPromise = User.find({ role: "Student" }).select("_id").lean();
  const operations = [];
  const students = await studentsPromise;

  for (const days of [3, 1]) {
    const targetDay = partsInTimezone(now, timeZone);
    const nextTargetDay = new Date(Date.UTC(targetDay.year, targetDay.month - 1, targetDay.day + days));
    const dueStart = zonedMidnight(nextTargetDay.getUTCFullYear(), nextTargetDay.getUTCMonth() + 1, nextTargetDay.getUTCDate(), timeZone);
    const followingDay = new Date(Date.UTC(nextTargetDay.getUTCFullYear(), nextTargetDay.getUTCMonth(), nextTargetDay.getUTCDate() + 1));
    const dueEnd = zonedMidnight(followingDay.getUTCFullYear(), followingDay.getUTCMonth() + 1, followingDay.getUTCDate(), timeZone);

    const [projectDeadlines, scheduledDeadlines, taskProjects] = await Promise.all([
      Project.find({ status: { $in: ["pending", "approved"] }, deadline: { $gte: dueStart, $lt: dueEnd } }).select("_id title student teamMembers").lean(),
      Deadline.find({ dueDate: { $gte: dueStart, $lt: dueEnd } }).select("_id name project").populate("project", "student teamMembers title").lean(),
      Project.find({ status: { $in: ["pending", "approved"] }, tasks: { $elemMatch: { dueDate: { $gte: dueStart, $lt: dueEnd }, status: { $ne: "done" } } } }).select("_id title student teamMembers tasks").lean(),
    ]);

    for (const project of projectDeadlines) {
      const recipients = project.teamMembers?.length ? project.teamMembers.map(String) : [String(project.student)];
      for (const userId of new Set(recipients)) operations.push({ updateOne: {
        filter: { user: userId, reminderKey: `project:${project._id}:${days}d` },
        update: { $setOnInsert: { user: userId, message: reminderMessage(project.title, days), type: "deadline", link: "/student", priority: days === 1 ? "high" : "medium", reminderKey: `project:${project._id}:${days}d` } },
        upsert: true,
      } });
    }

    for (const deadline of scheduledDeadlines) {
      const linkedStudents = deadline.project?.teamMembers?.length ? deadline.project.teamMembers.map(String) : deadline.project?.student ? [String(deadline.project.student)] : [];
      const recipients = linkedStudents.length ? linkedStudents : students.map((student) => String(student._id));
      for (const userId of recipients) {
        const reminderKey = `deadline:${deadline._id}:${days}d`;
        const projectTitle = deadline.project?.title;
        const title = deadline.name || projectTitle || "Project milestone";
        const message = reminderMessage(title, days);
        operations.push({ updateOne: {
          filter: { user: userId, reminderKey },
          update: { $setOnInsert: { user: userId, message, type: "deadline", link: "/student/notifications", priority: days === 1 ? "high" : "medium", reminderKey } },
          upsert: true,
        } });
      }
    }

    for (const project of taskProjects) {
      const members = [...new Set([String(project.student), ...(project.teamMembers || []).map(String)])];
      for (const task of project.tasks || []) {
        if (task.status === "done" || !task.dueDate || task.dueDate < dueStart || task.dueDate >= dueEnd) continue;
        const recipients = task.assignee ? [String(task.assignee)] : members;
        for (const userId of new Set(recipients)) {
          const reminderKey = `task:${project._id}:${task._id}:${days}d`;
          operations.push({ updateOne: {
            filter: { user: userId, reminderKey },
            update: { $setOnInsert: { user: userId, message: reminderMessage(`${task.title} (${project.title})`, days), type: "deadline", link: "/student/workspace", priority: days === 1 ? "high" : "medium", reminderKey } },
            upsert: true,
          } });
        }
      }
    }
  }

  if (!operations.length) return { remindersMatched: 0, notificationsUpserted: 0 };
  const result = await Notification.bulkWrite(operations, { ordered: false });
  return { remindersMatched: operations.length, notificationsUpserted: result.upsertedCount || 0 };
}

function startDeadlineReminderJob() {
  const task = cron.schedule("0 8 * * *", async () => {
    try {
      const result = await sendDeadlineReminders(new Date(), REMINDER_TIMEZONE);
      console.info(`Deadline reminder job complete: ${result.notificationsUpserted} notification(s) created.`);
    } catch (error) {
      console.error("Deadline reminder job failed:", error.message);
    }
  }, { timezone: REMINDER_TIMEZONE });
  return task;
}

module.exports = { sendDeadlineReminders, startDeadlineReminderJob };
