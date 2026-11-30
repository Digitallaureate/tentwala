import { applicationDefault, cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { createHash } from "node:crypto";
import { RsvpError, type RsvpEvent } from "@/lib/rsvp";

export function adminApp() {
  const existing = getApps().find((app) => app.name === "rsvp");
  if (existing) return existing;
  const credentials = process.env.FIREBASE_ADMIN_SERVICE_ACCOUNT;
  return initializeApp({
    credential: credentials ? cert(JSON.parse(credentials)) : applicationDefault(),
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  }, "rsvp");
}
export const database = () => getFirestore(adminApp());
export const bucket = () => getStorage(adminApp()).bucket();
export const hash = (value: string) => createHash("sha256").update(value).digest("hex");
export const eventRef = (id: string) => {
  if (!/^[a-z0-9-]{5,120}$/.test(id)) throw new RsvpError("Event not found.", 404);
  return database().collection("rsvpEvents").doc(id);
};

export async function identity(request: Request) {
  const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!token) throw new RsvpError("Please sign in to manage RSVPs.", 401);
  try {
    const user = await getAuth(adminApp()).verifyIdToken(token, true);
    if (!user.email || !user.email_verified) throw new RsvpError("Please verify your account email before continuing.", 403);
    const email = user.email.toLowerCase();
    const admins = (process.env.RSVP_ADMIN_EMAILS ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
    return { uid: user.uid, email, admin: admins.includes(email) };
  } catch (error) {
    if (error instanceof RsvpError) throw error;
    const code = typeof error === "object" && error !== null && "code" in error && typeof error.code === "string" ? error.code : "unknown";
    if (["auth/id-token-expired", "auth/id-token-revoked"].includes(code)) {
      throw new RsvpError("Your session has expired. Please sign in again.", 401);
    }
    if (["auth/user-disabled", "auth/user-not-found"].includes(code)) {
      throw new RsvpError("This host account is no longer available. Please contact Tentwala.", 401);
    }
    if (["auth/argument-error", "auth/invalid-id-token"].includes(code)) {
      throw new RsvpError("Your sign-in could not be verified. Please sign in again. If this continues, check that the website and server use the same Firebase project.", 401);
    }
    console.error("RSVP server authentication failed", { code });
    if (["app/invalid-credential", "auth/invalid-credential", "auth/insufficient-permission", "ENOENT"].includes(code) || error instanceof SyntaxError) {
      throw new RsvpError("Firebase server credentials are missing, invalid, or lack permission. The RSVP server setup needs to be completed; signing in again will not fix this.", 503);
    }
    throw new RsvpError("The RSVP server could not verify your sign-in. Please check the server's Firebase credentials and connectivity, then try again.", 503);
  }
}

export async function managedEvent(request: Request, id: string) {
  const user = await identity(request);
  const ref = eventRef(id);
  const snapshot = await ref.get();
  if (!snapshot.exists) throw new RsvpError("Event not found.", 404);
  const data = snapshot.data()!;
  if (!user.admin && data.hostEmail !== user.email) throw new RsvpError("You do not have access to this event.", 403);
  return { user, ref, data };
}

export function publicEvent(id: string, data: FirebaseFirestore.DocumentData): RsvpEvent {
  return {
    id, boyName: data.boyName, girlName: data.girlName, date: data.date, time: data.time,
    venue: data.venue, mapsUrl: data.mapsUrl, message: data.message, deadline: data.deadline,
    meals: data.meals, boyPhoto: data.boyPhoto || "", girlPhoto: data.girlPhoto || "", status: data.status,
  };
}

export async function limitedBody(request: Request, maxBytes: number) {
  if (Number(request.headers.get("content-length")) > maxBytes) throw new RsvpError("Request is too large.", 413);
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > maxBytes) { await reader.cancel(); throw new RsvpError("Request is too large.", 413); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return bytes;
}

export async function jsonBody(request: Request) {
  const raw = new TextDecoder().decode(await limitedBody(request, 16_384));
  try {
    const input = JSON.parse(raw);
    if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error();
    return input as Record<string, unknown>;
  } catch { throw new RsvpError("Please send a valid form."); }
}

export function failure(error: unknown) {
  if (error instanceof RsvpError) return Response.json({ error: error.message }, { status: error.status, headers: { "Cache-Control": "no-store" } });
  console.error("RSVP backend error", error instanceof Error ? error.message : "Unknown error");
  return Response.json({ error: "RSVP service is unavailable. Please try again or contact Tentwala." }, { status: 503 });
}
export function reply(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function rateLimit(request: Request, eventId: string) {
  // Cloud Run supplies X-Forwarded-For. Trust the rightmost proxy-added address.
  const ip = request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "unknown";
  const window = Math.floor(Date.now() / 3_600_000);
  const ref = database().collection("rsvpRateLimits").doc(hash(`${eventId}:${ip}:${window}`));
  await database().runTransaction(async (tx) => {
    const doc = await tx.get(ref);
    if ((doc.data()?.count ?? 0) >= 20) throw new RsvpError("Too many submissions. Please try again in an hour.", 429);
    tx.set(ref, { count: (doc.data()?.count ?? 0) + 1, expiresAt: new Date((window + 2) * 3_600_000) });
  });
}
