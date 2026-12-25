import type { DensityTag } from "./calendar-tags";
import { minutesBetween, zonedHourMinute } from "./dates";

function eveningCall(end: Date | null, start: Date, timeZone: string): boolean {
  const startLocal = zonedHourMinute(start, timeZone);
  if (startLocal.hour >= 18) return true;
  if (!end) return false;
  const endLocal = zonedHourMinute(end, timeZone);
  return endLocal.hour > 18 || (endLocal.hour === 18 && endLocal.minute > 0);
}

export function densityTagsForDay(
  meetings: { start: Date; end: Date | null }[],
  timeZone: string,
): { meetingMinutes: number; densityTags: DensityTag[] } {
  const sorted = [...meetings].sort((a, b) => a.start.getTime() - b.start.getTime());
  const meetingMinutes = sorted.reduce((sum, meeting) => {
    const end = meeting.end ?? new Date(meeting.start.getTime() + 30 * 60000);
    return sum + minutesBetween(meeting.start, end);
  }, 0);

  const tags: DensityTag[] = [];
  if (meetingMinutes > 240) tags.push("high_meeting_load");

  let streak = 1;
  let longest = sorted.length > 0 ? 1 : 0;
  for (let i = 1; i < sorted.length; i += 1) {
    const prevEnd = sorted[i - 1].end ?? sorted[i - 1].start;
    const gap = minutesBetween(prevEnd, sorted[i].start);
    if (sorted[i].start.getTime() < prevEnd.getTime() || gap <= 10) {
      streak += 1;
      longest = Math.max(longest, streak);
    } else {
      streak = 1;
    }
  }
  if (longest >= 2) tags.push("back_to_back");

  if (sorted.some((meeting) => eveningCall(meeting.end, meeting.start, timeZone))) {
    tags.push("evening_calls");
  }

  return { meetingMinutes, densityTags: tags };
}
