export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let current = "";
  let row: string[] = [];
  let inQuotes = false;

  const input = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < input.length; i += 1) {
    const char = input[i];
    const next = input[i + 1];
    if (inQuotes) {
      if (char === '"' && next === '"') {
        current += '"';
        i += 1;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        current += char;
      }
      continue;
    }
    if (char === '"') {
      inQuotes = true;
    } else if (char === ",") {
      row.push(current);
      current = "";
    } else if (char === "\n") {
      row.push(current);
      rows.push(row);
      row = [];
      current = "";
    } else if (char !== "\r") {
      current += char;
    }
  }
  if (current.length > 0 || row.length > 0) {
    row.push(current);
    rows.push(row);
  }

  if (rows.length === 0) return [];
  const headers = rows[0].map((header) => header.trim());
  return rows
    .slice(1)
    .filter((values) => values.some((value) => value.trim() !== ""))
    .map((values) => {
      const record: Record<string, string> = {};
      headers.forEach((header, index) => {
        record[header] = (values[index] ?? "").trim();
      });
      return record;
    });
}

export function normalizeHeader(header: string): string {
  return header.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function getField(row: Record<string, string>, aliases: string[]): string {
  const entries = Object.entries(row);
  for (const alias of aliases) {
    const wanted = normalizeHeader(alias);
    const match = entries.find(([header]) => normalizeHeader(header) === wanted);
    if (match && match[1] !== "") return match[1];
  }
  return "";
}

export function parseNumber(value: string): number | null {
  if (!value) return null;
  const parsed = Number(value.replace(/,/g, ""));
  return Number.isFinite(parsed) ? parsed : null;
}

export function parseBool(value: string): boolean {
  return ["true", "yes", "1", "y"].includes(value.trim().toLowerCase());
}

export function parseWhoopDate(value: string, timezone?: string): Date | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (/Z$|[+-]\d{2}:\d{2}$/.test(trimmed)) {
    const date = new Date(trimmed);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  const match = trimmed.match(
    /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)$/,
  );
  if (!match) {
    const date = new Date(trimmed);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  const time = match[2].length === 5 ? `${match[2]}:00` : match[2];
  const offset = timezoneOffset(timezone);
  const date = new Date(`${match[1]}T${time}${offset}`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function timezoneOffset(timezone?: string): string {
  if (!timezone) return "Z";
  const utc = timezone.match(/UTC\s*([+-])\s*(\d{1,2})(?::?(\d{2}))?/i);
  if (utc) {
    const hours = utc[2].padStart(2, "0");
    const minutes = utc[3] ?? "00";
    return `${utc[1]}${hours}:${minutes}`;
  }
  const plain = timezone.match(/^([+-]\d{2}):?(\d{2})$/);
  if (plain) return `${plain[1]}:${plain[2]}`;
  return "Z";
}

export function cycleDateKey(date: Date, timezoneOffsetValue?: string | null): string {
  const offset = timezoneOffset(timezoneOffsetValue ?? undefined);
  const shifted = new Date(date.getTime() + offsetToMinutes(offset) * 60000);
  return shifted.toISOString().slice(0, 10);
}

function offsetToMinutes(offset: string): number {
  if (offset === "Z") return 0;
  const match = offset.match(/([+-])(\d{2}):(\d{2})/);
  if (!match) return 0;
  const sign = match[1] === "-" ? -1 : 1;
  return sign * (Number(match[2]) * 60 + Number(match[3]));
}
