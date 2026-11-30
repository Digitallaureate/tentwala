"use client";
import { useState } from "react";
import type { RsvpEvent } from "@/lib/rsvp";
import { Field, Notice } from "./shared";
export function EventForm({ initial, hostEmail, onSave }: { initial?: RsvpEvent; hostEmail?: string; onSave: (values: Record<string, string>) => Promise<void> }) {
  const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  return <form onSubmit={async (e) => { e.preventDefault(); setBusy(true); setError(""); const values = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>; try { await onSave(values); } catch (err) { setError(err instanceof Error ? err.message : "Unable to save event."); } finally { setBusy(false); } }}>
    <div className="rsvp-grid"><Field label="Boy’s name"><input name="boyName" required maxLength={80} defaultValue={initial?.boyName} placeholder="e.g. Rohan" /></Field><Field label="Girl’s name"><input name="girlName" required maxLength={80} defaultValue={initial?.girlName} placeholder="e.g. Priya" /></Field></div>
    <div className="rsvp-grid"><Field label="Engagement date"><input name="date" type="date" required defaultValue={initial?.date} /></Field><Field label="Time (India)"><input name="time" type="time" required defaultValue={initial?.time} /></Field></div>
    <Field label="Venue and address"><textarea name="venue" required maxLength={400} defaultValue={initial?.venue} rows={2} placeholder="Venue name and full address" /></Field>
    <Field label="Google Maps link (optional)"><input name="mapsUrl" type="url" maxLength={1000} defaultValue={initial?.mapsUrl} placeholder="https://maps.google.com/…" /></Field>
    <Field label="Invitation message"><textarea name="message" maxLength={2000} rows={4} defaultValue={initial?.message ?? "Together with our families, we invite you to celebrate our engagement. Your presence would mean the world to us."} /></Field>
    <div className="rsvp-grid"><Field label="RSVP closing date" hint="Responses close at the end of this day, India time."><input name="deadline" type="date" required defaultValue={initial?.deadline} /></Field><Field label="Food options"><select name="meals" defaultValue={initial?.meals ?? "both"}><option value="both">Vegetarian & non-vegetarian</option><option value="veg">Vegetarian only</option><option value="nonveg">Non-vegetarian only</option></select></Field></div>
    {!initial && <Field label="Host’s email" hint="This host can sign in to view this event’s responses. Use your own email to manage it yourself."><input name="hostEmail" type="email" required maxLength={254} defaultValue={hostEmail} /></Field>}
    {error && <Notice error>{error}</Notice>}<button className="rsvp-button" disabled={busy}>{busy ? "Saving…" : initial ? "Save event details" : "Create draft & add photos"}</button>
  </form>;
}
