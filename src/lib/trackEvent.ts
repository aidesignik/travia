"use client";

import type { ClientEventName, ClientEventProps } from "@/lib/analyticsEvents";

/**
 * Sends a browser-side analytics event (see CLIENT_EVENT_SCHEMAS). Fire and
 * forget: `keepalive` lets it finish even when the page or panel closes
 * right after (e.g. "abandoned" on closing the New ride form), and any
 * failure is ignored — analytics must never get in the user's way.
 */
export function trackEvent<N extends ClientEventName>(name: N, props: ClientEventProps<N>) {
  try {
    void fetch("/api/carrier/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, props }),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Never surface analytics errors.
  }
}
