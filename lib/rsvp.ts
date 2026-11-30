export type MealOption = "both" | "veg" | "nonveg";
export type RsvpEvent = {
  id: string;
  boyName: string;
  girlName: string;
  date: string;
  time: string;
  venue: string;
  mapsUrl: string;
  message: string;
  deadline: string;
  meals: MealOption;
  boyPhoto: string;
  girlPhoto: string;
  status: "draft" | "published" | "closed";
};
export type GuestResponse = {
  id: string;
  name: string;
  mobile: string;
  attending: boolean;
  guests: number;
  veg: number;
  nonveg: number;
  message: string;
  updatedAt: string;
};

export class RsvpError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

function text(value: unknown, label: string, max: number, required = true) {
  if (typeof value !== "string" || value.trim().length > max || (required && !value.trim())) {
    throw new RsvpError(`Please enter a valid ${label} (up to ${max} characters).`);
  }
  return value.trim();
}

function date(value: unknown, label: string) {
  const result = text(value, label, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(result) || !Number.isFinite(Date.parse(`${result}T00:00:00Z`)) || new Date(`${result}T00:00:00Z`).toISOString().slice(0, 10) !== result) {
    throw new RsvpError(`Please enter a valid ${label}.`);
  }
  return result;
}

export function validateEvent(input: Record<string, unknown>) {
  const eventDate = date(input.date, "event date");
  const deadline = date(input.deadline, "RSVP deadline");
  if (deadline > eventDate) throw new RsvpError("The RSVP deadline must be on or before the engagement date.");
  const time = text(input.time, "event time", 5);
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new RsvpError("Please choose a valid event time.");
  const mapsUrl = text(input.mapsUrl ?? "", "map link", 1000, false);
  if (mapsUrl) {
    let url: URL;
    try { url = new URL(mapsUrl); } catch { throw new RsvpError("Please enter a valid HTTPS map link."); }
    if (url.protocol !== "https:") throw new RsvpError("Please use an HTTPS map link.");
  }
  if (!["veg", "nonveg", "both"].includes(String(input.meals))) throw new RsvpError("Please select the food options.");
  return {
    boyName: text(input.boyName, "boy's name", 80),
    girlName: text(input.girlName, "girl's name", 80),
    date: eventDate, time, deadline,
    venue: text(input.venue, "venue", 400), mapsUrl,
    message: text(input.message ?? "", "invitation message", 2000, false),
    meals: input.meals as MealOption,
  };
}

export function normalizeMobile(value: unknown) {
  const raw = text(value, "mobile number", 25);
  if (!/^\+?[\d\s()-]+$/.test(raw)) throw new RsvpError("Please enter a valid mobile number.");
  let mobile = raw.replace(/\D/g, "");
  if (mobile.length === 10) mobile = `91${mobile}`;
  if (!/^[1-9]\d{9,14}$/.test(mobile)) throw new RsvpError("Please enter a mobile number with country code.");
  return mobile;
}

export function validateResponse(input: Record<string, unknown>, meals: MealOption) {
  if (typeof input.attending !== "boolean") throw new RsvpError("Please tell us whether you will attend.");
  const name = text(input.name, "name", 100);
  const mobile = normalizeMobile(input.mobile);
  const message = text(input.message ?? "", "message", 1000, false);
  if (!input.attending) return { name, mobile, message, attending: false, guests: 0, veg: 0, nonveg: 0 };
  const { guests, veg, nonveg } = input;
  if (![guests, veg, nonveg].every((n) => typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 50) || (guests as number) < 1) {
    throw new RsvpError("Please enter whole meal and guest counts, with 1 to 50 guests.");
  }
  if ((veg as number) + (nonveg as number) !== guests) throw new RsvpError("Vegetarian and non-vegetarian meals must add up to the total guests.");
  if ((meals === "veg" && nonveg !== 0) || (meals === "nonveg" && veg !== 0)) throw new RsvpError("Please choose meals offered by this event.");
  return { name, mobile, message, attending: true, guests: guests as number, veg: veg as number, nonveg: nonveg as number };
}

export function isRsvpOpen(event: Pick<RsvpEvent, "deadline" | "status">, now = new Date()) {
  // A deadline includes the entire selected day in India.
  return event.status === "published" && now.getTime() <= Date.parse(`${event.deadline}T23:59:59.999+05:30`);
}

export function csvCell(value: unknown) {
  const str = String(value ?? "");
  const safe = /^[\s]*[=+@-]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}
