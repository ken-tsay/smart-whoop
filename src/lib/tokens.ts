import { prisma } from "./prisma";
import { decryptSecret, encryptSecret } from "./crypto";
import { getWhoopEnv, WHOOP_TOKEN_URL } from "./env";

export type StoredTokens = {
  accessToken: string;
  refreshToken: string;
  expiresAt: Date;
  scope: string;
  tokenType: string;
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

let refreshLock: Promise<StoredTokens> | null = null;

export async function saveTokens(tokens: {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  scope?: string;
  tokenType?: string;
}): Promise<void> {
  const expiresAt = new Date(Date.now() + Math.max(tokens.expiresIn - 60, 30) * 1000);
  await prisma.whoopToken.upsert({
    where: { id: 1 },
    create: {
      id: 1,
      encryptedAccessToken: await encryptSecret(tokens.accessToken),
      encryptedRefreshToken: await encryptSecret(tokens.refreshToken),
      expiresAt,
      scope: tokens.scope ?? "",
      tokenType: tokens.tokenType ?? "bearer",
    },
    update: {
      encryptedAccessToken: await encryptSecret(tokens.accessToken),
      encryptedRefreshToken: await encryptSecret(tokens.refreshToken),
      expiresAt,
      scope: tokens.scope ?? "",
      tokenType: tokens.tokenType ?? "bearer",
    },
  });
}

export async function loadTokens(): Promise<StoredTokens | null> {
  const row = await prisma.whoopToken.findUnique({ where: { id: 1 } });
  if (!row) return null;
  return {
    accessToken: await decryptSecret(row.encryptedAccessToken),
    refreshToken: await decryptSecret(row.encryptedRefreshToken),
    expiresAt: row.expiresAt,
    scope: row.scope,
    tokenType: row.tokenType,
  };
}

export async function hasStoredTokens(): Promise<boolean> {
  const row = await prisma.whoopToken.findUnique({ where: { id: 1 } });
  return Boolean(row);
}

async function requestToken(body: URLSearchParams): Promise<TokenResponse> {
  const response = await fetch(WHOOP_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const json = (await response.json()) as TokenResponse;
  if (!response.ok || !json.access_token) {
    const detail = json.error_description || json.error || `HTTP ${response.status}`;
    throw new Error(`WHOOP token request failed: ${detail}`);
  }
  return json;
}

export async function exchangeAuthorizationCode(code: string): Promise<void> {
  const env = getWhoopEnv();
  if (!env) {
    throw new Error("WHOOP OAuth is not configured");
  }

  const json = await requestToken(
    new URLSearchParams({
      grant_type: "authorization_code",
      code,
      client_id: env.clientId,
      client_secret: env.clientSecret,
      redirect_uri: env.redirectUri,
    }),
  );

  if (!json.refresh_token) {
    throw new Error("WHOOP did not return a refresh token. Confirm the offline scope is enabled.");
  }

  await saveTokens({
    accessToken: json.access_token!,
    refreshToken: json.refresh_token,
    expiresIn: json.expires_in ?? 3600,
    scope: json.scope,
    tokenType: json.token_type,
  });
}

async function refreshTokens(current: StoredTokens): Promise<StoredTokens> {
  const env = getWhoopEnv();
  if (!env) {
    throw new Error("WHOOP OAuth is not configured");
  }

  const json = await requestToken(
    new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: current.refreshToken,
      client_id: env.clientId,
      client_secret: env.clientSecret,
      scope: "offline",
    }),
  );

  const refreshToken = json.refresh_token || current.refreshToken;
  await saveTokens({
    accessToken: json.access_token!,
    refreshToken,
    expiresIn: json.expires_in ?? 3600,
    scope: json.scope ?? current.scope,
    tokenType: json.token_type ?? current.tokenType,
  });

  const stored = await loadTokens();
  if (!stored) throw new Error("Failed to persist refreshed WHOOP tokens");
  return stored;
}

export async function getValidAccessToken(): Promise<string> {
  const current = await loadTokens();
  if (!current) {
    throw new Error("WHOOP is not connected. Connect WHOOP or import a CSV export first.");
  }

  if (current.expiresAt.getTime() > Date.now() + 30_000) {
    return current.accessToken;
  }

  if (!refreshLock) {
    refreshLock = refreshTokens(current).finally(() => {
      refreshLock = null;
    });
  }

  const refreshed = await refreshLock;
  return refreshed.accessToken;
}
