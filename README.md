# Smart Whoop

Personal WHOOP analytics dashboard. Slice 1 loads recovery, sleep, and strain from the WHOOP API v2 or from an official Data Export ZIP. Slice 2 adds a read-only Google Calendar stress analyzer. Slice 3 adds a daily coaching card.

## Setup

1. Copy `.env.example` to `.env.local`.
2. Create an app in the [WHOOP Developer Dashboard](https://developer.whoop.com).
3. Set the WHOOP Redirect URL to `{APP_URL}/api/auth/whoop/callback`. For local development that is `http://localhost:3000/api/auth/whoop/callback`.
4. Enable WHOOP scopes: `offline`, `read:recovery`, `read:cycles`, `read:sleep`, `read:workout`, `read:profile`, `read:body_measurement`.
5. Put the WHOOP Client ID and Client Secret in `.env.local` as `WHOOP_CLIENT_ID` and `WHOOP_CLIENT_SECRET`.
6. Create a Google Cloud project, enable the **Google Calendar API**, and configure the OAuth consent screen.
7. Create an OAuth client ID of type **Web application**.
8. Add this authorized redirect URI: `{APP_URL}/api/auth/google/callback`. For local development that is `http://localhost:3000/api/auth/google/callback`.
9. Put the Google client ID and secret in `.env.local` as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, and set `APP_URL`.

The Calendar connection requests only `https://www.googleapis.com/auth/calendar.readonly`.

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Data

- **Connect WHOOP** starts OAuth2 at `/api/auth/whoop`. Tokens are encrypted at rest and refreshed automatically.
- **Sync Now** pulls cycles, recoveries, sleeps, workouts, profile, and body measurements.
- **Import ZIP** accepts WHOOP's official Data Export (`physiological_cycles.csv`, `sleeps.csv`, `workouts.csv`) so history works before OAuth is connected.
- **Connect Calendar** starts Google OAuth at `/api/auth/google`. Tokens are encrypted at rest and refreshed automatically.
- **Sync Calendar** pulls the last 90 days of primary-calendar events, then auto-tags them by type (1:1s, reviews, interviews, deep work, standups, all-hands, calls, meetings) and by density (more than 4 hours of meetings, back-to-back streaks, calls after 6 PM).

The **Top Stress Drivers** view ranks which meeting types and schedule patterns most often precede a next-morning HRV drop or poor sleep. Each calendar day is compared with official WHOOP fields only: non-workout Day Strain (Day Strain minus logged workouts), that night's sleep quality, and next-morning HRV and Recovery.

The **daily coaching card** uses the last 14 days of stored WHOOP data plus today's calendar. It sets a bedtime target from sleep need, sleep debt, and the consistency trend, then recommends a strain zone and a workout (high intensity, Zone 2, or active recovery) from Recovery and today's meeting hours, back-to-back blocks, and late meetings. If WHOOP or calendar data is missing, the card names what is missing and does not invent advice.

If WHOOP or Google credentials are missing, the matching connect path fails with a clear error. CSV import still works. Calendar events already stored in the local database are enough for coaching and Top Stress Drivers.
