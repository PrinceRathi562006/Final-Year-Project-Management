# ProjectHub

ProjectHub is a role based project management system for final year projects. The React/Vite client is in `client/`; the Express/MongoDB API is in `server/`.

## Local setup

Requirements: Node.js 20 or newer, MongoDB, and (for file uploads) a Cloudinary account.

1. Copy `server/.env.example` to `server/.env` and set `MONGO_URI` and a long random `JWT_SECRET`.
2. Set `FRONTEND_URL=http://localhost:5173`. Add Cloudinary credentials for project file uploads. Add SMTP credentials to enable email.
3. In `server/`, run `npm install`, then `npm run dev` (API on port 4000).
4. In `client/`, run `npm install`, then `npm run dev` (Vite on port 5173).

The client uses `http://localhost:4000/api/v1` in development. Set `VITE_API_URL` in `client/.env` to override it. In production, configure `VITE_API_URL` to the API's `/api/v1` URL, set `FRONTEND_URL` on the API, and configure the frontend origin in `server/app.js`'s allowed origins list. Auth cookies require HTTPS in production.

## Accounts and roles

Student and Teacher accounts are registered by an authenticated Admin through the admin portal or the Admin-only `/api/v1/auth/register` endpoint. There is no public self-registration. For the first Admin, set the `INITIAL_ADMIN_*` variables in `server/.env`, run `npm run create-admin` from `server/`, then remove those bootstrap values. Roles are enforced by the API as well as the client.

## Main workflows

- Admins manage users, supervisor assignments, deadlines, project reviews, groups, announcements and reports.
- Students submit proposals, request supervisors, join groups, upload files, log contributions, view feedback and manage meetings.
- Teachers review proposals, supervise projects, score rubrics, manage milestones, meet with students and review files.
- The Project workspace provides task boards and timelines, comments and mentions, project chat with existing-file attachments, public GitHub repository browsing, an AI planning assistant, milestone tracking, reports, announcements and an `.ics` calendar export.

## Environment variables

See `server/.env.example`. MongoDB should run as a replica set for multi document transactions. File uploads require configured Cloudinary credentials; uploaded content is private. SMTP is required for password reset email and outbound project email. The reminder job runs daily using `REMINDER_TIMEZONE`. Set `OPENAI_API_KEY` and `OPENAI_MODEL` to enable the AI assistant; set `GITHUB_TOKEN` optionally to raise the public GitHub API rate limit.

## Deployment checklist

- Use unique production secrets and a restricted database user; never commit `.env` files.
- Configure HTTPS, exact frontend origin, persistent MongoDB replica set, Cloudinary and SMTP.
- Configure the frontend rewrite for browser routes and `VITE_API_URL` for the deployed API.
- Set backups and retention rules for student records and project files; confirm local legal/institutional requirements before keeping or exporting personal data.
- Run the client lint/build and server test commands in CI before release. Add monitored health checks and error reporting in the hosting platform.

## API overview

All APIs are prefixed with `/api/v1`. Existing role APIs are `/auth`, `/admin`, `/student`, `/teacher`, and `/notifications`. Workspace APIs require authentication:

- `GET /workspace/archive?q=&status=&department=&supervisor=&page=&limit=`: role scoped, paginated project archive.
- `GET /workspace/calendar` and `/workspace/calendar.ics`: role scoped deadline and meeting calendar view/export.
- `GET /workspace/announcements`; Admin only: `POST /workspace/announcements`.
- `GET /workspace/preferences`; `PATCH /workspace/preferences` to manage project email updates.
- `GET /workspace/reports`: Admin only.
- `GET /workspace/projects/:projectId`: milestones, activity, contributions, and rubric scores.
- `POST /workspace/projects/:projectId/milestones`; `PATCH /workspace/projects/:projectId/milestones/:milestoneId`.
- `POST /workspace/projects/:projectId/contributions`: student contribution log.
- `POST /workspace/projects/:projectId/peer-reviews`: student to student team evaluation.
- `POST /workspace/projects/:projectId/rubric`: teacher/Admin assessment score.

## Data and privacy

The app stores account details, project proposals, reviews, meetings, activity and uploaded project files. Access should be limited to the student, their team, assigned supervisor and authorized administrators. Establish a documented retention and deletion schedule with the institution before production use. Account deletion removes or updates linked records according to the existing service behavior; validate this policy against institutional requirements and backups.
