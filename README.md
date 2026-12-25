# Smart Whoop

Personal WHOOP analytics dashboard. Slice 1 loads recovery, sleep, and strain from the WHOOP API v2 or from an official Data Export ZIP.

## Setup

1. Copy `.env.example` to `.env.local`.
2. Create an app in the [WHOOP Developer Dashboard](https://developer.whoop.com).
3. Set the app Redirect URL to `{APP_URL}/api/auth/whoop/callback`. For local development that is `http://localhost:3000/api/auth/whoop/callback`.
4. Enable scopes: `offline`, `read:recovery`, `read:cycles`, `read:sleep`, `read:workout`, `read:profile`, `read:body_measurement`.
5. Put the Client ID and Client Secret in `.env.local` as `WHOOP_CLIENT_ID` and `WHOOP_CLIENT_SECRET`, and set `APP_URL`.

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Data

- **Connect WHOOP** starts OAuth2 at `/api/auth/whoop`. Tokens are encrypted at rest and refreshed automatically.
- **Sync Now** pulls cycles, recoveries, sleeps, workouts, profile, and body measurements.
- **Import ZIP** accepts WHOOP's official Data Export (`physiological_cycles.csv`, `sleeps.csv`, `workouts.csv`) so history works before OAuth is connected.

If WHOOP credentials are missing, Connect WHOOP fails with a clear error. CSV import still works.

Google Calendar and the coaching card are later slices.
