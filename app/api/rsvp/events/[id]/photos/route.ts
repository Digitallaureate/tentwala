import { RsvpError } from "@/lib/rsvp";
import { bucket, eventRef, failure, limitedBody, managedEvent } from "@/lib/rsvp-server";

type Context = { params: Promise<{ id: string }> };
export const runtime = "nodejs";
const maxSize = 4 * 1024 * 1024;

export async function POST(request: Request, { params }: Context) {
  try {
    const { id } = await params;
    const { ref } = await managedEvent(request, id);
    const bytesIn = await limitedBody(request, maxSize + 16384);
    const form = await new Response(bytesIn, { headers: { "Content-Type": request.headers.get("content-type") || "" } }).formData();
    const person = form.get("person");
    const file = form.get("photo");
    if (person !== "boy" && person !== "girl") throw new RsvpError("Please choose whose photo to upload.");
    if (!(file instanceof File) || !file.size || file.size > maxSize) throw new RsvpError("Please upload a photo smaller than 4 MB.");
    const bytes = Buffer.from(await file.arrayBuffer());
    const mime = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff ? "image/jpeg"
      : bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])) ? "image/png"
      : bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP" ? "image/webp" : null;
    if (!mime) throw new RsvpError("Please choose a JPEG, PNG, or WebP photo.");
    await bucket().file(`rsvp/${id}/${person}`).save(bytes, { contentType: mime, resumable: false });
    const url = `/api/rsvp/events/${id}/photos?person=${person}&v=${Date.now()}`;
    await ref.update({ [`${person}Photo`]: url });
    return Response.json({ url });
  } catch (error) { return failure(error); }
}

export async function GET(request: Request, { params }: Context) {
  try {
    const { id } = await params;
    const person = new URL(request.url).searchParams.get("person");
    if (person !== "boy" && person !== "girl") throw new RsvpError("Photo not found.", 404);
    const doc = await eventRef(id).get();
    if (!doc.exists) throw new RsvpError("Photo not found.", 404);
    if (doc.data()!.status === "draft") await managedEvent(request, id);
    const file = bucket().file(`rsvp/${id}/${person}`);
    const [exists] = await file.exists();
    if (!exists) throw new RsvpError("Photo not found.", 404);
    const [metadata] = await file.getMetadata();
    const [bytes] = await file.download();
    return new Response(new Uint8Array(bytes), { headers: { "Content-Type": metadata.contentType || "image/jpeg", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
  } catch (error) { return failure(error); }
}
