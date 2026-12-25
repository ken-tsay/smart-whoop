import { classifyEvent } from "./calendar-tags";
import { getPrimaryCalendar, listPrimaryEvents, type GoogleCalendarEvent } from "./google-calendar";
import { updateGoogleCalendarMeta } from "./google-tokens";
import { prisma } from "./prisma";

const SYNC_DAYS = 90;

function parseEventBounds(event: GoogleCalendarEvent): {
  start: Date;
  end: Date | null;
  allDay: boolean;
  timezone: string | null;
} | null {
  if (event.start?.dateTime) {
    const start = new Date(event.start.dateTime);
    if (Number.isNaN(start.getTime())) return null;
    const end = event.end?.dateTime ? new Date(event.end.dateTime) : null;
    return {
      start,
      end: end && !Number.isNaN(end.getTime()) ? end : null,
      allDay: false,
      timezone: event.start.timeZone ?? event.end?.timeZone ?? null,
    };
  }

  if (event.start?.date) {
    const start = new Date(`${event.start.date}T00:00:00Z`);
    if (Number.isNaN(start.getTime())) return null;
    const end = event.end?.date ? new Date(`${event.end.date}T00:00:00Z`) : null;
    return {
      start,
      end: end && !Number.isNaN(end.getTime()) ? end : null,
      allDay: true,
      timezone: event.start.timeZone ?? null,
    };
  }

  return null;
}

function selfResponse(event: GoogleCalendarEvent): string | null {
  const self = event.attendees?.find((attendee) => attendee.self);
  return self?.responseStatus ?? null;
}

function conferenceUri(event: GoogleCalendarEvent): string | null {
  return event.conferenceData?.entryPoints?.find((entry) => entry.uri)?.uri ?? null;
}

export async function syncFromGoogleCalendar(): Promise<{ events: number; timezone: string | null }> {
  const log = await prisma.syncLog.create({
    data: { source: "calendar", status: "running" },
  });

  try {
    const calendar = await getPrimaryCalendar();
    const timezone = calendar.timeZone ?? null;
    await updateGoogleCalendarMeta({ calendarId: calendar.id || "primary", timezone });

    const timeMax = new Date();
    timeMax.setUTCDate(timeMax.getUTCDate() + 1);
    const timeMin = new Date();
    timeMin.setUTCDate(timeMin.getUTCDate() - SYNC_DAYS);

    const remote = await listPrimaryEvents(timeMin, timeMax);
    const keptIds: string[] = [];

    for (const event of remote) {
      if (!event.id || event.status === "cancelled") continue;
      const response = selfResponse(event);
      if (response === "declined") continue;
      const bounds = parseEventBounds(event);
      if (!bounds) continue;

      const attendeeCount = event.attendees?.length ?? 0;
      const classified = classifyEvent({
        summary: event.summary,
        description: event.description,
        location: event.location,
        hangoutLink: event.hangoutLink,
        conferenceUri: conferenceUri(event),
        attendeeCount,
        googleEventType: event.eventType,
        transparency: event.transparency,
      });

      const data = {
        calendarId: calendar.id || "primary",
        summary: event.summary ?? null,
        description: event.description ?? null,
        location: event.location ?? null,
        start: bounds.start,
        end: bounds.end,
        allDay: bounds.allDay,
        timezone: bounds.timezone ?? timezone,
        status: event.status ?? null,
        htmlLink: event.htmlLink ?? null,
        hangoutLink: event.hangoutLink ?? conferenceUri(event),
        attendeeCount,
        selfResponse: response,
        eventType: classified.eventType,
        tags: JSON.stringify(classified.tags),
      };

      await prisma.calendarEvent.upsert({
        where: { id: event.id },
        create: { id: event.id, ...data },
        update: data,
      });
      keptIds.push(event.id);
    }

    await prisma.calendarEvent.deleteMany({
      where: {
        start: { gte: timeMin, lte: timeMax },
        id: { notIn: keptIds.length > 0 ? keptIds : ["__none__"] },
      },
    });

    await prisma.syncLog.update({
      where: { id: log.id },
      data: {
        status: "ok",
        finishedAt: new Date(),
        message: `Synced ${keptIds.length} calendar events.`,
      },
    });

    return { events: keptIds.length, timezone };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Google Calendar sync failed";
    await prisma.syncLog.update({
      where: { id: log.id },
      data: { status: "error", finishedAt: new Date(), message },
    });
    throw error;
  }
}
