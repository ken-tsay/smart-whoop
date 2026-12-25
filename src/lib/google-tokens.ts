import { prisma } from "./prisma";
import { decryptSecret, encryptSecret } from "./crypto";
import { getGoogleEnv, GOOGLE_TOKEN_URL } from "./google-env";

export type StoredGoogleTokens = {
  accessToken: string;
  refreshToken: string;
  expiresAt: Date;
  scope: string;
  tokenType: string;
  calendarId: string;
  timezone: string | null;
};

type TokenResponse = {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  token_type?: string;
  error?: string;
  error_description?: string;
};

let refreshLock: Promise<StoredGoogleTokens> | null = null;

export async function saveGoogleTokens(tokens: {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  scope?: string;
  tokenType?: string;
  calendarId?: string;
  timezone?: string | null;
}): Promise<void> {
  const expiresAt = new Date(Date.now() + Math.max(tokens.expiresIn - 60, 30) * 1000);
  const existing = await prisma.googleToken.findUnique({ where: { id: 1 } });
  await prisma.googleToken.upsert({
    where: { id: 1 },
    create: {
      id: 1,
      encryptedAccessToken: await encryptSecret(tokens.accessToken),
      encryptedRefreshToken: await encryptSecret(tokens.refreshToken),
      expiresAt,
      scope: tokens.scope ?? "",
      tokenType: tokens.tokenType ?? "Bearer",
      calendarId: tokens.calendarId ?? "primary",
      timezone: tokens.timezone ?? null,
    },
    update: {
      encryptedAccessToken: await encryptSecret(tokens.accessToken),
      encryptedRefreshToken: await encryptSecret(tokens.refreshToken),
      expiresAt,
      scope: tokens.scope ?? existing?.scope ?? "",
      tokenType: tokens.tokenType ?? existing?.tokenType ?? "Bearer",
      calendarId: tokens.calendarId ?? existing?.calendarId ?? "primary",
      timezone: tokens.timezone === undefined ? existing?.timezone ?? null : tokens.timezone,
    },
  });
}

export async function loadGoogleTokens(): Promise<StoredGoogleTokens | null> {
  const row = await prisma.googleToken.findUnique({ where: { id: 1 } });
  if (!row) return null;
  return {
    accessToken: await decryptSecret(row.encryptedAccessToken),
    refreshToken: await decryptSecret(row.encryptedRefreshToken),
    expiresAt: row.expiresAt,
    scope: row.scope,
    tokenType: row.tokenType,
    calendarId: row.calendarId,
    timezone: row.timezone,
  };
}

export async function hasStoredGoogleTokens(): Promise<boolean> {
  const row = await prisma.googleToken.findUnique({ where: { id: 1 } });
  return Boolean(row);
}

async function requestGoogleToken(body: URLSearchParams): Promise<TokenResponse> {
  const response = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const json = (await response.json()) as TokenResponse;
  if (!response.ok || !json.access_token) {
    const detail = json.error_description || json.error || `HTTP ${response.status}`;
    throw new Error(`Google token request failed: ${detail}`);
  }
  return json;
}

export async function exchangeGoogleAuthorizationCode(code: string): Promise<void> {
  const env = getGoogleEnv();
  if (!env) {
    throw new Error("Google Calendar OAuth is not configured");
  }

  const json = await requestGoogleToken(
    new URLSearchParams({
      grant_type: "authorization_code",
      code,
      client_id: env.clientId,
      client_secret: env.clientSecret,
      redirect_uri: env.redirectUri,
    }),
  );

  if (!json.refresh_token) {
    throw new Error(
      "Google did not return a refresh token. Reconnect Calendar and approve offline access.",
    );
  }

  await saveGoogleTokens({
    accessToken: json.access_token!,
    refreshToken: json.refresh_token,
    expiresIn: json.expires_in ?? 3600,
    scope: json.scope,
    tokenType: json.token_type,
  });
}

async function refreshGoogleTokens(current: StoredGoogleTokens): Promise<StoredGoogleTokens> {
  const env = getGoogleEnv();
  if (!env) {
    throw new Error("Google Calendar OAuth is not configured");
  }

  const json = await requestGoogleToken(
    new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: current.refreshToken,
      client_id: env.clientId,
      client_secret: env.clientSecret,
    }),
  );

  await saveGoogleTokens({
    accessToken: json.access_token!,
    refreshToken: json.refresh_token || current.refreshToken,
    expiresIn: json.expires_in ?? 3600,
    scope: json.scope ?? current.scope,
    tokenType: json.token_type ?? current.tokenType,
    calendarId: current.calendarId,
    timezone: current.timezone,
  });

  const stored = await loadGoogleTokens();
  if (!stored) throw new Error("Failed to persist refreshed Google tokens");
  return stored;
}

export async function getValidGoogleAccessToken(): Promise<string> {
  const current = await loadGoogleTokens();
  if (!current) {
    throw new Error("Google Calendar is not connected. Connect Calendar to sync events.");
  }

  if (current.expiresAt.getTime() > Date.now() + 30_000) {
    return current.accessToken;
  }

  if (!refreshLock) {
    refreshLock = refreshGoogleTokens(current).finally(() => {
      refreshLock = null;
    });
  }

  const refreshed = await refreshLock;
  return refreshed.accessToken;
}

export async function updateGoogleCalendarMeta(meta: {
  calendarId?: string;
  timezone?: string | null;
}): Promise<void> {
  await prisma.googleToken.update({
    where: { id: 1 },
    data: {
      calendarId: meta.calendarId,
      timezone: meta.timezone,
    },
  });
}
