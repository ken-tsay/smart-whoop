import { GOOGLE_CALENDAR_API } from "./google-env";
import { getValidGoogleAccessToken, loadGoogleTokens } from "./google-tokens";
import { prisma } from "./prisma";

export type GoogleCalendarMeta = {
  id: string;
  summary?: string;
  timeZone?: string;
};

export type GoogleCalendarEvent = {
  id: string;
  status?: string;
  summary?: string;
  description?: string;
  location?: string;
  htmlLink?: string;
  hangoutLink?: string;
  transparency?: string;
  eventType?: string;
  start?: { date?: string; dateTime?: string; timeZone?: string };
  end?: { date?: string; dateTime?: string; timeZone?: string };
  attendees?: { self?: boolean; responseStatus?: string }[];
  conferenceData?: { entryPoints?: { uri?: string }[] };
};

type EventList = {
  items?: GoogleCalendarEvent[];
  nextPageToken?: string;
};

async function googleFetch(path: string, retried = false): Promise<Response> {
  const token = await getValidGoogleAccessToken();
  const response = await fetch(`${GOOGLE_CALENDAR_API}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });

  if (response.status === 401 && !retried) {
    const current = await loadGoogleTokens();
    if (current) {
      await prisma.googleToken.update({
        where: { id: 1 },
        data: { expiresAt: new Date(0) },
      });
    }
    return googleFetch(path, true);
  }

  if (response.status === 429 && !retried) {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    return googleFetch(path, true);
  }

  return response;
}

export async function googleCalendarGet<T>(path: string): Promise<T> {
  const response = await googleFetch(path);
  if (!response.ok) {
    throw new Error(`Google Calendar API ${path} failed with HTTP ${response.status}`);
  }
  return (await response.json()) as T;
}

export async function getPrimaryCalendar(): Promise<GoogleCalendarMeta> {
  return googleCalendarGet<GoogleCalendarMeta>("/calendars/primary");
}

export async function listPrimaryEvents(timeMin: Date, timeMax: Date): Promise<GoogleCalendarEvent[]> {
  const events: GoogleCalendarEvent[] = [];
  let pageToken: string | undefined;

  do {
    const params = new URLSearchParams({
      timeMin: timeMin.toISOString(),
      timeMax: timeMax.toISOString(),
      singleEvents: "true",
      orderBy: "startTime",
      maxResults: "2500",
      showDeleted: "false",
    });
    if (pageToken) params.set("pageToken", pageToken);
    const page = await googleCalendarGet<EventList>(`/calendars/primary/events?${params.toString()}`);
    events.push(...(page.items ?? []));
    pageToken = page.nextPageToken;
  } while (pageToken);

  return events;
}
