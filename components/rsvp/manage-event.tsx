"use client";
/* eslint-disable @next/next/no-img-element -- Host preview uses authenticated image blobs. */
import { useCallback, useEffect, useState } from "react";
import type { User } from "firebase/auth";
import { csvCell, type GuestResponse, type RsvpEvent } from "@/lib/rsvp";
import { EventForm } from "./event-form";
import { GuestForm, Invitation } from "./invitation";
import { Field, HostGate, Notice, rsvpRequest, RsvpShell } from "./shared";

function ManageEvent({ id, user }: { id: string; user: User }) {
  const [event, setEvent] = useState<RsvpEvent>();
  const [responses, setResponses] = useState<GuestResponse[]>([]);
  const [photos, setPhotos] = useState<{ boy?: string; girl?: string }>({});
  const [tab, setTab] = useState<"details" | "preview" | "responses">("details");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [editing, setEditing] = useState<GuestResponse>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState("");
  const load = useCallback(async () => {
    const [details, guestData] = await Promise.all([rsvpRequest(`/api/rsvp/events/${id}?manage=1`, user), rsvpRequest(`/api/rsvp/events/${id}/responses`, user)]);
    setEvent(details.event); setResponses(guestData.responses);
  }, [id, user]);
  useEffect(() => { let active = true;
    Promise.all([rsvpRequest(`/api/rsvp/events/${id}?manage=1`, user), rsvpRequest(`/api/rsvp/events/${id}/responses`, user)])
      .then(([details, guestData]) => { if (active) { setEvent(details.event); setResponses(guestData.responses); setLink(`${window.location.origin}/rsvp/${id}`); } })
      .catch((err) => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [id, user]);
  const boyPhoto = event?.boyPhoto; const girlPhoto = event?.girlPhoto;
  useEffect(() => { let active = true; const urls: string[] = [];
    async function getPhotos() {
      const token = await user.getIdToken();
      const entries = await Promise.all(([['boy', boyPhoto], ['girl', girlPhoto]] as const).map(async ([person, url]) => {
        if (!url) return [person, ""];
        const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
        if (!response.ok) throw new Error("Unable to load a portrait. Please try uploading it again.");
        const objectUrl = URL.createObjectURL(await response.blob()); urls.push(objectUrl); return [person, objectUrl];
      }));
      if (active) setPhotos(Object.fromEntries(entries)); else urls.forEach(URL.revokeObjectURL);
    }
    getPhotos().catch((err) => { if (active) setError(err.message); });
    return () => { active = false; urls.forEach(URL.revokeObjectURL); };
  }, [boyPhoto, girlPhoto, user]);

  async function action(work: () => Promise<void>, success: string) {
    setBusy(true); setError(""); setNotice("");
    try { await work(); await load(); setNotice(success); } catch (err) { setError(err instanceof Error ? err.message : "Unable to complete this action."); } finally { setBusy(false); }
  }
  if (!event) return error ? <Notice error>{error}</Notice> : <Notice>Loading your celebration…</Notice>;
  const currentEvent = event;
  const visible = responses.filter((r) => `${r.name} ${r.mobile}`.toLowerCase().includes(query.toLowerCase()) && (filter === "all" || (filter === "yes" ? r.attending : !r.attending)));
  const totals = responses.reduce((sum, r) => ({ guests: sum.guests + r.guests, veg: sum.veg + r.veg, nonveg: sum.nonveg + r.nonveg, declined: sum.declined + (r.attending ? 0 : 1) }), { guests: 0, veg: 0, nonveg: 0, declined: 0 });
  function exportCsv() {
    const rows: unknown[][] = [["Name", "Mobile", "Attending", "Guests", "Vegetarian", "Non-vegetarian", "Message", "Updated at"], ...visible.map((r) => [r.name, r.mobile, r.attending ? "Yes" : "No", r.guests, r.veg, r.nonveg, r.message, r.updatedAt])];
    const url = URL.createObjectURL(new Blob(["\uFEFF", rows.map((row) => row.map(csvCell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = `${id}-rsvp.csv`; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function changeStatus(status: RsvpEvent["status"]) { await action(async () => { await rsvpRequest(`/api/rsvp/events/${id}`, user, { method: "PATCH", body: JSON.stringify({ status }) }); }, status === "published" ? "Your invitation is live. Copy the link below to share with guests." : status === "closed" ? "Responses are closed. The invitation remains available." : "Invitation saved as a private draft."); }
  return <><div className="rsvp-toolbar"><div><p className="rsvp-eyebrow">Your engagement invitation</p><h1>{event.boyName} & {event.girlName}</h1><span className={`rsvp-badge ${event.status}`}>{event.status}</span></div><div className="rsvp-actions">{event.status !== "published" ? <button className="rsvp-button" disabled={busy} onClick={() => changeStatus("published")}>{event.status === "closed" ? "Reopen RSVP" : "Publish invitation"}</button> : <><button className="rsvp-button rsvp-secondary" disabled={busy} onClick={() => changeStatus("closed")}>Close responses</button><button className="rsvp-text-button" disabled={busy} onClick={() => changeStatus("draft")}>Unpublish</button></>}</div></div>
    {error && <Notice error>{error}</Notice>}{notice && <Notice>{notice}</Notice>}
    <section className="rsvp-card rsvp-share"><div><h2>{event.status === "draft" ? "Your invitation link" : "Ready to share"}</h2><p className="rsvp-muted">{event.status === "draft" ? "Publish when you are ready. Guests cannot open a draft invitation." : "Send this common link to every family. Guest responses stay private."}</p><input aria-label="Invitation link" value={link} readOnly onFocus={(e) => e.target.select()} /></div><div className="rsvp-actions"><button className="rsvp-button rsvp-secondary" disabled={event.status === "draft"} onClick={async () => { try { await navigator.clipboard.writeText(link); setNotice("Invitation link copied."); } catch { setNotice("Select the invitation link above and copy it manually."); } }}>Copy link</button>{event.status !== "draft" && <><a className="rsvp-button rsvp-secondary" href={`https://wa.me/?text=${encodeURIComponent(`You’re invited to ${event.boyName} & ${event.girlName}’s engagement! Please RSVP: ${link}`)}`} target="_blank" rel="noopener noreferrer">Share on WhatsApp</a><a className="rsvp-text-button" href={`/rsvp/${id}`} target="_blank" rel="noopener noreferrer">Open invitation ↗</a></>}</div></section>
    <div className="rsvp-tabs" aria-label="Event sections">{([['details', 'Event & photos'], ['preview', 'Preview invitation'], ['responses', `Responses (${responses.length})`]] as const).map(([key, label]) => <button key={key} className={tab === key ? "active" : ""} aria-pressed={tab === key} onClick={() => setTab(key)}>{label}</button>)}</div>
    {tab === "details" && <div className="rsvp-editor-grid"><section className="rsvp-card"><h2>The celebration details</h2><EventForm initial={event} onSave={async (values) => { await rsvpRequest(`/api/rsvp/events/${id}`, user, { method: "PATCH", body: JSON.stringify(values) }); await load(); setNotice("Event details saved."); }} /></section><section className="rsvp-card"><h2>The happy couple</h2><p className="rsvp-muted">Add one portrait of each person. JPEG, PNG or WebP, up to 4 MB each.</p>{(["boy", "girl"] as const).map((person) => <div className="rsvp-upload" key={person}>{photos[person] && <img src={photos[person]} alt={event[`${person}Name`]} width={180} height={220} />}<Field label={`${event[`${person}Name`]}’s photo`}><input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={(e) => { const file = e.target.files?.[0]; if (!file) return; if (file.size > 4 * 1024 * 1024) { setError("Please choose a photo smaller than 4 MB."); return; } const form = new FormData(); form.set("person", person); form.set("photo", file); void action(async () => { await rsvpRequest(`/api/rsvp/events/${id}/photos`, user, { method: "POST", body: form }); }, "Photo saved."); e.target.value = ""; }} /></Field></div>)}</section></div>}
    {tab === "preview" && <Invitation event={event} preview photoUrls={photos} />}
    {tab === "responses" && <><div className="rsvp-stats">{[["Responses", responses.length], ["Guests attending", totals.guests], ["Vegetarian meals", totals.veg], ["Non-veg meals", totals.nonveg], ["Declined", totals.declined]].map(([label, value]) => <div className="rsvp-card" key={label}><strong>{value}</strong><span>{label}</span></div>)}</div><section className="rsvp-card"><div className="rsvp-toolbar"><h2>Guest responses</h2><div className="rsvp-actions"><button className="rsvp-text-button" disabled={busy} onClick={() => action(load, "Responses refreshed.")}>Refresh</button><button className="rsvp-button rsvp-secondary" onClick={exportCsv} disabled={!visible.length}>Download CSV</button></div></div><div className="rsvp-grid"><Field label="Search guests"><input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name or mobile number" /></Field><Field label="Attendance"><select value={filter} onChange={(e) => setFilter(e.target.value)}><option value="all">All responses</option><option value="yes">Attending</option><option value="no">Declined</option></select></Field></div><p className="rsvp-muted">Showing {visible.length} of {responses.length} responses. CSV downloads include the current filter. A common link cannot track people who haven’t responded.</p><div className="rsvp-table-wrap"><table><thead><tr>{["Guest", "Attending", "Guests", "Veg", "Non-veg", "Message", "Action"].map((label) => <th key={label}>{label}</th>)}</tr></thead><tbody>{visible.map((r) => <tr key={r.id}><td><strong>{r.name}</strong><br /><a href={`tel:+${r.mobile}`}>+{r.mobile}</a></td><td>{r.attending ? "Yes" : "No"}</td><td>{r.guests}</td><td>{r.veg}</td><td>{r.nonveg}</td><td className="rsvp-message-cell">{r.message || "—"}</td><td><button className="rsvp-text-button" onClick={() => setEditing(r)}>Edit</button></td></tr>)}</tbody></table></div>{visible.length === 0 && <Notice>No guest responses to show yet.</Notice>}</section>{editing && <section className="rsvp-card"><div className="rsvp-toolbar"><h2>Correct response: {editing.name}</h2><button className="rsvp-text-button" onClick={() => setEditing(undefined)}>Close</button></div><GuestForm key={editing.id} event={currentEvent} initial={editing} onSave={async (data) => { await rsvpRequest(`/api/rsvp/events/${id}/responses`, user, { method: "PATCH", body: JSON.stringify(data) }); await load(); setEditing(undefined); setNotice("Guest response updated."); }} /></section>}</>}
  </>;
}
export function ManageEventPage({ id }: { id: string }) { return <RsvpShell><HostGate>{(user) => <ManageEvent key={user.uid} id={id} user={user} />}</HostGate></RsvpShell>; }
