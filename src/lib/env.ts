export const WHOOP_SCOPES = [
  "offline",
  "read:recovery",
  "read:cycles",
  "read:sleep",
  "read:workout",
  "read:profile",
  "read:body_measurement",
] as const;

export const WHOOP_AUTH_URL = "https://api.prod.whoop.com/oauth/oauth2/auth";
export const WHOOP_TOKEN_URL = "https://api.prod.whoop.com/oauth/oauth2/token";
export const WHOOP_API_BASE = "https://api.prod.whoop.com/developer";

export type WhoopEnv = {
  clientId: string;
  clientSecret: string;
  appUrl: string;
  redirectUri: string;
};

export function missingWhoopEnv(): string[] {
  const missing: string[] = [];
  if (!process.env.WHOOP_CLIENT_ID?.trim()) missing.push("WHOOP_CLIENT_ID");
  if (!process.env.WHOOP_CLIENT_SECRET?.trim()) missing.push("WHOOP_CLIENT_SECRET");
  if (!process.env.APP_URL?.trim()) missing.push("APP_URL");
  return missing;
}

export function getWhoopEnv(): WhoopEnv | null {
  if (missingWhoopEnv().length > 0) return null;
  const appUrl = process.env.APP_URL!.replace(/\/$/, "");
  return {
    clientId: process.env.WHOOP_CLIENT_ID!.trim(),
    clientSecret: process.env.WHOOP_CLIENT_SECRET!.trim(),
    appUrl,
    redirectUri: `${appUrl}/api/auth/whoop/callback`,
  };
}

export function credentialsErrorMessage(): string {
  const missing = missingWhoopEnv();
  if (missing.length === 0) return "";
  return `WHOOP OAuth is not configured. Missing ${missing.join(", ")}. Copy .env.example to .env.local and add your WHOOP Developer Dashboard credentials. CSV import still works without them.`;
}
