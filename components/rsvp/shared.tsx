"use client";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut, sendPasswordResetEmail, sendEmailVerification, type User } from "firebase/auth";
import app from "@/lib/firebase";

export async function rsvpRequest(path: string, user?: User, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  if (user) headers.set("Authorization", `Bearer ${await user.getIdToken()}`);
  if (init.body && !(init.body instanceof FormData)) headers.set("Content-Type", "application/json");
  let response = await fetch(path, { ...init, headers, cache: "no-store" });
  // Refresh a stale ID token once. Server configuration failures return 503
  // and must not trigger another sign-in or a retry of a submitted form.
  if (response.status === 401 && user) {
    headers.set("Authorization", `Bearer ${await user.getIdToken(true)}`);
    response = await fetch(path, { ...init, headers, cache: "no-store" });
  }
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Unable to complete your request.");
  return data;
}
export function RsvpShell({ children }: { children: ReactNode }) { return <main className="rsvp-page"><div className="rsvp-container">{children}</div></main>; }
export function Notice({ children, error = false }: { children: ReactNode; error?: boolean }) { return <p className={`rsvp-notice ${error ? "rsvp-error" : ""}`} role={error ? "alert" : "status"}>{children}</p>; }
export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) { return <label className="rsvp-field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>; }

function EmailVerification({ user }: { user: User }) {
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (!cooldown) return;
    const timer = window.setTimeout(() => setCooldown((seconds) => seconds - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  async function send() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await sendEmailVerification(user);
      setNotice(`Firebase accepted the verification email request for ${user.email}. Check your Inbox, Spam and All Mail for the verification link. Delivery may take a few minutes.`);
      setCooldown(60);
    } catch (err) {
      const code = typeof err === "object" && err !== null && "code" in err && typeof err.code === "string" ? err.code : "";
      if (code === "auth/too-many-requests") {
        setError("Firebase has temporarily limited verification requests. Wait before trying again; repeated clicks can extend the restriction. (auth/too-many-requests)");
        setCooldown(60);
      } else if (code === "auth/network-request-failed") {
        setError("The verification request could not reach Firebase. Check your internet connection or browser blockers, then try again. (auth/network-request-failed)");
      } else if (["auth/user-token-expired", "auth/invalid-user-token", "auth/requires-recent-login"].includes(code)) {
        setError("Your session needs to be refreshed. Sign out, sign in again, and request the verification email.");
      } else {
        const suffix = /^auth\/[a-z-]+$/.test(code) ? ` (${code})` : "";
        setError(`Firebase could not send the verification email. Contact Tentwala with this error${suffix}.`);
      }
    } finally {
      setBusy(false);
    }
  }

  async function check() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await user.reload();
      await user.getIdToken(true);
      if (user.emailVerified) window.location.reload();
      else setNotice("Your email has not been verified yet. Open the verification link in your email, then check again here.");
    } catch {
      setError("Unable to refresh your account. Please sign out and sign in again.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="rsvp-card">
    <h1>Verify your email</h1>
    <p>Verify <strong>{user.email}</strong> before managing invitations.</p>
    <p className="rsvp-muted">Select “Send verification email” to request a link. Check Spam and All Mail if it does not appear in your Inbox.</p>
    {error && <Notice error>{error}</Notice>}
    {notice && <Notice>{notice}</Notice>}
    <div className="rsvp-actions">
      <button className="rsvp-button" disabled={busy || cooldown > 0} onClick={send}>{busy ? "Please wait…" : cooldown > 0 ? `Resend in ${cooldown}s` : "Send verification email"}</button>
      <button className="rsvp-button rsvp-secondary" disabled={busy} onClick={check}>I’ve verified my email</button>
    </div>
  </section>;
}

export function HostGate({ children }: { children: (user: User) => ReactNode }) {
  const [user, setUser] = useState<User | null>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => onAuthStateChanged(getAuth(app), setUser), []);
  if (user === undefined) return <Notice>Loading your account…</Notice>;
  if (user) return <><div className="rsvp-account"><Link href="/rsvp/manage">My events</Link><span>{user.email}</span><button type="button" onClick={() => signOut(getAuth(app)).catch(() => setError("Unable to sign out. Please try again."))}>Sign out</button></div>{error && <Notice error>{error}</Notice>}{!user.emailVerified ? <EmailVerification user={user} /> : children(user)}</>;
  return <section className="rsvp-card rsvp-login"><p className="rsvp-eyebrow">For event hosts</p><h1>Welcome back</h1><p>Sign in to create invitations and manage your guest responses.</p><form onSubmit={async (e) => { e.preventDefault(); setBusy(true); setError(""); setNotice(""); const values = new FormData(e.currentTarget); try { await signInWithEmailAndPassword(getAuth(app), String(values.get("email")), String(values.get("password"))); } catch { setError("Unable to sign in. Check your email and password and make sure your host account has been set up."); } finally { setBusy(false); } }}>
    <Field label="Email"><input name="email" type="email" autoComplete="username" required /></Field><Field label="Password"><input name="password" type="password" autoComplete="current-password" required minLength={6} /></Field>
    {error && <Notice error>{error}</Notice>}{notice && <Notice>{notice}</Notice>}<button className="rsvp-button" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
    <button className="rsvp-text-button" type="button" disabled={busy} onClick={async (e) => { const email = String(new FormData(e.currentTarget.closest("form")!).get("email")); if (!email) { setError("Enter your email address first."); return; } setBusy(true); setError(""); try { await sendPasswordResetEmail(getAuth(app), email); setNotice("If an account exists, you will receive a password reset email."); } catch { setError("Unable to send a reset email. Please contact Tentwala."); } finally { setBusy(false); } }}>Forgot password?</button>
  </form><p className="rsvp-muted">Event creation is currently available to the Tentwala team. Contact us to arrange your invitation.</p></section>;
}
