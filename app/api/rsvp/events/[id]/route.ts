import { RsvpError, validateEvent } from "@/lib/rsvp";
import { eventRef, failure, jsonBody, managedEvent, publicEvent, reply } from "@/lib/rsvp-server";

type Context = { params: Promise<{ id: string }> };
export const runtime = "nodejs";

export async function GET(request: Request, { params }: Context) {
  try {
    const { id } = await params;
    if (new URL(request.url).searchParams.get("manage") === "1") {
      const { data, user } = await managedEvent(request, id);
      return reply({ event: publicEvent(id, data), admin: user.admin, hostEmail: data.hostEmail });
    }
    const doc = await eventRef(id).get();
    if (!doc.exists || doc.data()!.status === "draft") throw new RsvpError("This invitation is not available yet.", 404);
    return reply({ event: publicEvent(id, doc.data()!) });
  } catch (error) { return failure(error); }
}

export async function PATCH(request: Request, { params }: Context) {
  try {
    const { id } = await params;
    const { ref, data } = await managedEvent(request, id);
    const input = await jsonBody(request);
    if (input.status !== undefined) {
      if (!["draft", "published", "closed"].includes(String(input.status))) throw new RsvpError("Invalid event status.");
      if (input.status === "published" && (!data.boyPhoto || !data.girlPhoto)) throw new RsvpError("Please upload both photos before publishing.");
      await ref.update({ status: input.status, updatedAt: new Date().toISOString() });
    } else {
      await ref.update({ ...validateEvent(input), updatedAt: new Date().toISOString() });
    }
    return reply({ ok: true });
  } catch (error) { return failure(error); }
}
