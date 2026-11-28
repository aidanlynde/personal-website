"use client";

import { useId, useState } from "react";

type Status = { kind: "idle" } | { kind: "sending" } | { kind: "done" } | { kind: "error"; message: string };

/** Adds the email to the newsletter list (backend: POST /newsletter/subscribe via /api/newsletter). */
export default function NewsletterForm({ source = "landing" }: { source?: string }) {
  const id = useId();
  const [status, setStatus] = useState<Status>({ kind: "idle" });

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    setStatus({ kind: "sending" });
    try {
      const res = await fetch("/api/newsletter/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: data.get("email"), company: data.get("company"), source }),
      });
      if (res.ok) {
        setStatus({ kind: "done" });
        form.reset();
        return;
      }
      const body = await res.json().catch(() => null);
      setStatus({ kind: "error", message: body?.error ?? "Something went wrong. Please try again." });
    } catch {
      setStatus({ kind: "error", message: "Couldn't reach the server. Please try again." });
    }
  }

  if (status.kind === "done") {
    return (
      <p className="nl-done" role="status">
        <span aria-hidden="true">✓</span> You&apos;re on the list. Talk soon.
      </p>
    );
  }

  return (
    <form className="nl-form" onSubmit={onSubmit}>
      <label htmlFor={id} className="sr-only">
        Email address
      </label>
      <input id={id} type="email" name="email" placeholder="you@email.com" autoComplete="email" required />
      {/* Honeypot: hidden from people and screen readers; bots tend to fill it in. */}
      <input type="text" name="company" tabIndex={-1} autoComplete="off" aria-hidden="true" className="nl-hp" />
      <button type="submit" disabled={status.kind === "sending"}>
        {status.kind === "sending" ? "Joining…" : "Join the list →"}
      </button>
      {status.kind === "error" && (
        <p className="nl-error" role="alert">
          {status.message}
        </p>
      )}
    </form>
  );
}
