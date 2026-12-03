import { z } from "zod";

// The product-analytics event list, shared by the server (lib/analytics.ts)
// and the browser (lib/trackEvent.ts). Small on purpose: ~15 events that
// answer "are companies using Travia, and does it fix what we say it
// fixes?" — see the admin Metrics page for how they're read. Props are IDs
// and enum-like values only; never names, addresses or phone numbers.

/** How a ride came to exist. */
export const RIDE_SOURCES = [
  "form", // "New ride" button
  "calendar", // click or drag on an empty calendar slot
  "duplicate", // "Duplicate ride" on an existing ride
  "assistant", // confirmed straight from an assistant draft
  "assistant_edited", // assistant draft opened in the full form first
  "booking_page", // the standalone /bookings/new page
] as const;
export type RideSource = (typeof RIDE_SOURCES)[number];

/** Where a vehicle/driver assignment was made. */
export const ASSIGN_VIA = ["calendar_drag", "ride_panel", "request_offer"] as const;
export type AssignVia = (typeof ASSIGN_VIA)[number];

// Events recorded by the server, inside the route that did the work.
export interface ServerEventProps {
  active_day: Record<string, never>;
  ride_created: { source: RideSource };
  ride_assigned: { via: AssignVia; vehicle: boolean; driver: boolean };
  ride_cancelled: { hours_after_creation: number };
  ride_deleted: { hours_after_creation: number };
  vehicle_added: Record<string, never>;
  driver_added: Record<string, never>;
  document_downloaded: { type: string };
  document_emailed: { count: number };
  // status_before: the document's state when its date was changed — an
  // "expired" or "expiring_soon" one being renewed is an alert acted on.
  expiry_date_updated: { doc: string; status_before: "expired" | "expiring_soon" | "valid" | "none" };
  assistant_message_sent: { message_number: number };
  assistant_draft_shown: Record<string, never>;
}

// Events sent from the browser — actions that never reach a route of
// their own (a "Send to driver" link, a dialog answer, closing a form).
// Validated by /api/carrier/events against these schemas.
export const CLIENT_EVENT_SCHEMAS = {
  availability_warning: z.object({ outcome: z.enum(["assigned_anyway", "declined"]) }),
  driver_message_sent: z.object({ channel: z.enum(["whatsapp", "viber", "sms", "copy"]) }),
  attention_item_opened: z.object({ entity: z.enum(["vehicle", "driver"]), status: z.enum(["expired", "expiringSoon"]) }),
  new_ride_form: z.object({
    outcome: z.enum(["created", "abandoned"]),
    seconds_open: z.number().int().min(0).max(86_400),
    source: z.enum(RIDE_SOURCES),
  }),
  assistant_draft_edited: z.object({}),
  assistant_feedback: z.object({ rating: z.enum(["up", "down"]) }),
} as const;

export type ClientEventName = keyof typeof CLIENT_EVENT_SCHEMAS;
export type ClientEventProps<N extends ClientEventName> = z.infer<(typeof CLIENT_EVENT_SCHEMAS)[N]>;
