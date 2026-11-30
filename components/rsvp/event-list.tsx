"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { User } from "firebase/auth";
import type { RsvpEvent } from "@/lib/rsvp";
import { HostGate, Notice, rsvpRequest, RsvpShell } from "./shared";
function Events({ user }: { user: User }) {
  const [events, setEvents] = useState<RsvpEvent[]>(); const [admin, setAdmin] = useState(false); const [error, setError] = useState("");
  useEffect(() => { let active = true; rsvpRequest("/api/rsvp/events", user).then((data) => { if (active) { setEvents(data.events); setAdmin(data.admin); } }).catch((err) => { if (active) setError(err.message); }); return () => { active = false; }; }, [user]);
  return <><div className="rsvp-toolbar"><div><p className="rsvp-eyebrow">Your celebrations, beautifully organised</p><h1>My RSVP events</h1></div>{admin && <Link className="rsvp-button" href="/rsvp/create">Create RSVP</Link>}</div>{error && <Notice error>{error}</Notice>}{!events && !error && <Notice>Loading your events…</Notice>}{events?.length === 0 && <section className="rsvp-card"><h2>Your next celebration starts here</h2><p>{admin ? "Create an engagement invitation to start collecting responses." : "No events have been assigned to your email yet. Contact Tentwala to set up your invitation."}</p></section>}<div className="rsvp-event-list">{events?.map((event) => <Link className="rsvp-card" key={event.id} href={`/rsvp/manage/${event.id}`}><span className={`rsvp-badge ${event.status}`}>{event.status}</span><h2>{event.boyName} & {event.girlName}</h2><p>{event.date} · {event.venue}</p><span className="rsvp-text-button">Manage invitation & responses →</span></Link>)}</div></>;
}
export function EventList() { return <RsvpShell><HostGate>{(user) => <Events user={user} />}</HostGate></RsvpShell>; }
