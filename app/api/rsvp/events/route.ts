import { randomBytes } from "node:crypto";
import { validateEvent, RsvpError } from "@/lib/rsvp";
import { database, failure, identity, jsonBody, publicEvent, reply } from "@/lib/rsvp-server";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const user = await identity(request);
    const collection = database().collection("rsvpEvents");
    const snapshot = await (user.admin ? collection : collection.where("hostEmail", "==", user.email)).limit(200).get();
    return reply({ admin: user.admin, events: snapshot.docs.map((doc) => ({ ...publicEvent(doc.id, doc.data()), hostEmail: doc.data().hostEmail })) });
  } catch (error) { return failure(error); }
}

export async function POST(request: Request) {
  try {
    const user = await identity(request);
    if (!user.admin) throw new RsvpError("Only the Tentwala team can create events at this time.", 403);
    const input = await jsonBody(request);
    const data = validateEvent(input);
    const hostEmail = typeof input.hostEmail === "string" ? input.hostEmail.trim().toLowerCase() : user.email;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(hostEmail) || hostEmail.length > 254) throw new RsvpError("Please enter a valid host email.");
    const slug = `${data.boyName}-${data.girlName}`.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "engagement";
    const id = `${slug}-${randomBytes(5).toString("hex")}`;
    await database().collection("rsvpEvents").doc(id).create({ ...data, hostEmail, createdBy: user.uid, status: "draft", boyPhoto: "", girlPhoto: "", createdAt: new Date().toISOString() });
    return reply({ id }, 201);
  } catch (error) { return failure(error); }
}
