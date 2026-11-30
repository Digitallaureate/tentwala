"use client";
import { useRouter } from "next/navigation";
import { EventForm } from "./event-form";
import { HostGate, rsvpRequest, RsvpShell } from "./shared";
export function CreatePage() {
  const router = useRouter();
  return <RsvpShell><HostGate>{(user) => <section className="rsvp-card"><p className="rsvp-eyebrow">A little beginning, a lifetime of love</p><h1>Create your engagement RSVP</h1><p className="rsvp-muted">Start with the details. Next, add the couple’s photos and preview your invitation before publishing.</p><EventForm hostEmail={user.email ?? ""} onSave={async (values) => { const { id } = await rsvpRequest("/api/rsvp/events", user, { method: "POST", body: JSON.stringify(values) }); router.push(`/rsvp/manage/${id}`); }} /></section>}</HostGate></RsvpShell>;
}
