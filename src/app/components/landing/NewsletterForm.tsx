"use client";

import { useId } from "react";

// TODO: no newsletter provider is wired up yet, so submitting does nothing.
export default function NewsletterForm() {
  const id = useId();
  return (
    <form className="nl-form" onSubmit={(e) => e.preventDefault()}>
      <label htmlFor={id} className="sr-only">
        Email address
      </label>
      <input id={id} type="email" name="email" placeholder="you@email.com" autoComplete="email" required />
      <button type="submit">Subscribe →</button>
    </form>
  );
}
