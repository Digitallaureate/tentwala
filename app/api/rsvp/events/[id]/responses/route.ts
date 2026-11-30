import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { RsvpError, isRsvpOpen, validateResponse } from "@/lib/rsvp";
import { database, eventRef, failure, hash, jsonBody, managedEvent, rateLimit, reply } from "@/lib/rsvp-server";

type Context = { params: Promise<{ id: string }> };
export const runtime = "nodejs";

function editToken(request: Request, id: string) {
  return request.headers.get("cookie")?.split(";").map((part) => part.trim()).find((part) => part.startsWith(`rsvp_${id}=`))?.split("=")[1] ?? "";
}

export async function GET(request: Request, { params }: Context) {
  try {
    const { id } = await params;
    const { ref } = await managedEvent(request, id);
    const docs = await ref.collection("responses").orderBy("updatedAt", "desc").get();
    return reply({ responses: docs.docs.map((doc) => { const { editHash: _secret, ...data } = doc.data(); void _secret; return { ...data, id: doc.id }; }) });
  } catch (error) { return failure(error); }
}

export async function POST(request: Request, { params }: Context) {
  try {
    const { id } = await params;
    const input = await jsonBody(request);
    if (input.website) throw new RsvpError("Unable to accept this response.");
    const ref = eventRef(id);
    const snapshot = await ref.get();
    const event = snapshot.data();
    if (!event || !isRsvpOpen(event as Parameters<typeof isRsvpOpen>[0])) throw new RsvpError("RSVPs are closed for this invitation.", 403);
    const data = validateResponse(input, event.meals);
    await rateLimit(request, id);
    const existingToken = editToken(request, id);
    const token = existingToken || randomBytes(32).toString("hex");
    const responseRef = ref.collection("responses").doc(hash(data.mobile));
    await database().runTransaction(async (tx) => {
      const [freshEvent, existing] = await Promise.all([tx.get(ref), tx.get(responseRef)]);
      if (!freshEvent.exists || !isRsvpOpen(freshEvent.data() as Parameters<typeof isRsvpOpen>[0])) throw new RsvpError("RSVPs are closed for this invitation.", 403);
      // Revalidate against food options that may have changed since the initial read.
      validateResponse(input, freshEvent.data()!.meals);
      if (existing.exists && (!existingToken || existing.data()!.editHash !== hash(existingToken))) {
        throw new RsvpError("This mobile number has already responded. Use the browser you originally used, or contact the host to make a correction.", 409);
      }
      tx.set(responseRef, { ...data, editHash: hash(token), updatedAt: new Date().toISOString() });
    });
    const response = NextResponse.json({ ok: true, updated: Boolean(existingToken) });
    response.cookies.set(`rsvp_${id}`, token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: `/api/rsvp/events/${id}/responses`, maxAge: 60 * 60 * 24 * 180 });
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (error) { return failure(error); }
}

export async function PATCH(request: Request, { params }: Context) {
  try {
    const { id } = await params;
    const { ref, data: event } = await managedEvent(request, id);
    const input = await jsonBody(request);
    const data = validateResponse(input, event.meals);
    const responseId = input.id;
    if (typeof responseId !== "string" || !/^[a-f0-9]{64}$/.test(responseId) || hash(data.mobile) !== responseId) throw new RsvpError("The original mobile number must be retained.");
    await ref.collection("responses").doc(responseId).update({ ...data, updatedAt: new Date().toISOString() });
    return reply({ ok: true });
  } catch (error) { return failure(error); }
}
