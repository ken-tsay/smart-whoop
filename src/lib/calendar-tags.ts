export const EVENT_TYPES = [
  "interview",
  "review",
  "one_on_one",
  "deep_work",
  "standup",
  "all_hands",
  "call",
  "meeting",
  "personal",
] as const;

export type EventType = (typeof EVENT_TYPES)[number];

export const DENSITY_TAGS = ["high_meeting_load", "back_to_back", "evening_calls"] as const;
export type DensityTag = (typeof DENSITY_TAGS)[number];

export const MEETING_TYPES: EventType[] = [
  "interview",
  "review",
  "one_on_one",
  "standup",
  "all_hands",
  "call",
  "meeting",
];

export const EVENT_TYPE_LABELS: Record<EventType, string> = {
  interview: "Interviews",
  review: "Reviews",
  one_on_one: "1:1s",
  deep_work: "Deep work",
  standup: "Standups",
  all_hands: "All-hands",
  call: "Calls",
  meeting: "Meetings",
  personal: "Personal holds",
};

export const DENSITY_LABELS: Record<DensityTag, string> = {
  high_meeting_load: "More than 4 hours of meetings",
  back_to_back: "Back-to-back meeting streaks",
  evening_calls: "Calls after 6 PM",
};

const TYPE_RULES: { type: EventType; patterns: RegExp[] }[] = [
  { type: "interview", patterns: [/\binterview\b/i, /\bhiring\b/i, /\bcandidate\b/i, /\bscreen(ing)?\b/i] },
  {
    type: "review",
    patterns: [/\breview\b/i, /\bperformance\b/i, /\bretro(spective)?\b/i, /\bpostmortem\b/i],
  },
  {
    type: "one_on_one",
    patterns: [/\b1\s*[:x×/-]\s*1\b/i, /\bone[\s-]?on[\s-]?one\b/i, /\b1on1\b/i, /\bcheck[\s-]?in\b/i],
  },
  {
    type: "deep_work",
    patterns: [/\bdeep work\b/i, /\bfocus(\s+time)?\b/i, /\bheads[\s-]?down\b/i, /\bno meetings?\b/i],
  },
  { type: "standup", patterns: [/\bstand[\s-]?up\b/i, /\bdaily sync\b/i, /\bdaily scrum\b/i] },
  { type: "all_hands", patterns: [/\ball[\s-]?hands\b/i, /\btown hall\b/i, /\bcompany meeting\b/i] },
];

const CALL_PATTERN = /\b(call|zoom|meet|teams|webex|hangout|video)\b/i;

export type TagInput = {
  summary?: string | null;
  description?: string | null;
  location?: string | null;
  hangoutLink?: string | null;
  conferenceUri?: string | null;
  attendeeCount?: number;
  googleEventType?: string | null;
  transparency?: string | null;
};

export function classifyEvent(input: TagInput): { eventType: EventType; tags: string[] } {
  if (input.googleEventType === "focusTime") {
    return { eventType: "deep_work", tags: ["deep_work"] };
  }
  if (input.googleEventType === "outOfOffice" || input.googleEventType === "workingLocation") {
    return { eventType: "personal", tags: ["personal"] };
  }

  const text = [input.summary, input.description, input.location].filter(Boolean).join(" ");
  const isCall = Boolean(
    input.hangoutLink ||
      input.conferenceUri ||
      CALL_PATTERN.test(text) ||
      /zoom\.us|meet\.google|teams\.microsoft/i.test(input.location ?? ""),
  );

  let eventType: EventType | null = null;
  for (const rule of TYPE_RULES) {
    if (rule.patterns.some((pattern) => pattern.test(text))) {
      eventType = rule.type;
      break;
    }
  }

  if (!eventType) {
    if (isCall) eventType = "call";
    else if ((input.attendeeCount ?? 0) >= 2) eventType = "meeting";
    else eventType = "personal";
  }

  const tags = new Set<string>([eventType]);
  if (isCall) tags.add("call");
  return { eventType, tags: [...tags] };
}

export function isMeetingType(eventType: string): boolean {
  return MEETING_TYPES.includes(eventType as EventType);
}

export function parseTags(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}
