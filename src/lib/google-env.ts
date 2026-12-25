export const GOOGLE_CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.readonly";
export const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
export const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
export const GOOGLE_CALENDAR_API = "https://www.googleapis.com/calendar/v3";

export type GoogleEnv = {
  clientId: string;
  clientSecret: string;
  appUrl: string;
  redirectUri: string;
};

export function missingGoogleEnv(): string[] {
  const missing: string[] = [];
  if (!process.env.GOOGLE_CLIENT_ID?.trim()) missing.push("GOOGLE_CLIENT_ID");
  if (!process.env.GOOGLE_CLIENT_SECRET?.trim()) missing.push("GOOGLE_CLIENT_SECRET");
  if (!process.env.APP_URL?.trim()) missing.push("APP_URL");
  return missing;
}

export function getGoogleEnv(): GoogleEnv | null {
  if (missingGoogleEnv().length > 0) return null;
  const appUrl = process.env.APP_URL!.replace(/\/$/, "");
  return {
    clientId: process.env.GOOGLE_CLIENT_ID!.trim(),
    clientSecret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
    appUrl,
    redirectUri: `${appUrl}/api/auth/google/callback`,
  };
}

export function googleCredentialsErrorMessage(): string {
  const missing = missingGoogleEnv();
  if (missing.length === 0) return "";
  return `Google Calendar OAuth is not configured. Missing ${missing.join(", ")}. Copy .env.example to .env.local and add your Google Cloud OAuth credentials. WHOOP CSV import still works without them.`;
}
