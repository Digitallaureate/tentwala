"use client";
import { useEffect, useState } from "react";
import type { RsvpEvent } from "@/lib/rsvp";
import { Invitation } from "./invitation";
import { Notice, rsvpRequest, RsvpShell } from "./shared";
export function GuestPage({ id }: { id: string }) {
  const [event, setEvent] = useState<RsvpEvent>(); const [error, setError] = useState("");
  useEffect(() => { let active = true; rsvpRequest(`/api/rsvp/events/${id}`).then((data) => { if (active) setEvent(data.event); }).catch((err) => { if (active) setError(err.message); }); return () => { active = false; }; }, [id]);
  return <RsvpShell>{error ? <Notice error>{error}</Notice> : event ? <Invitation event={event} /> : <Notice>Opening your invitation…</Notice>}</RsvpShell>;
}
