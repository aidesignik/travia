import { after } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { ServerEventProps } from "@/lib/analyticsEvents";
import { expiryStatus } from "@/lib/expiryStatus";

interface Actor {
  carrierId?: string | null;
  userId?: string | null;
}

async function write(name: string, actor: Actor, props: object, dedupeKey?: string) {
  try {
    await prisma.analyticsEvent.create({
      data: {
        name,
        carrierId: actor.carrierId ?? null,
        userId: actor.userId ?? null,
        props: props as Prisma.InputJsonValue,
        dedupeKey,
      },
    });
  } catch (err) {
    // A duplicate dedupeKey just means it was already counted.
    if ((err as { code?: string }).code !== "P2002") console.error("analytics: failed to record", name, err);
  }
}

/**
 * Records a product-analytics event once the response has been sent, so it
 * never slows the request down and a failure never breaks it. Call it from
 * a route handler or server component, after the action has succeeded.
 */
export function track<N extends keyof ServerEventProps>(name: N, actor: Actor, props: ServerEventProps[N]) {
  after(() => write(name, actor, props));
}

/** Records a browser-reported event (already validated) right away. */
export function recordClientEvent(name: string, actor: Actor, props: object) {
  return write(name, actor, props);
}

/** Counts a user as active today (UTC) — at most once per user per day. */
export function trackActiveDay(actor: Actor & { userId: string }) {
  const day = new Date().toISOString().slice(0, 10);
  after(() => write("active_day", actor, {}, `active_day:${actor.userId}:${day}`));
}

/**
 * Records `expiry_date_updated` for each document whose expiry date changed
 * — with the status it had before, so renewals of expired/expiring
 * documents (the "Needs attention" alerts being acted on) can be counted.
 */
export function trackExpiryChanges(actor: Actor, docs: Array<{ doc: string; before: Date | null; after: Date | null }>) {
  // Compared by calendar day: the forms send a date without a time, so an
  // untouched document would otherwise look "changed" on every save.
  const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
  for (const { doc, before, after: next } of docs) {
    if (!next || day(before) === day(next)) continue;
    const status = expiryStatus(before);
    track("expiry_date_updated", actor, {
      doc,
      status_before: !before ? "none" : status === "expired" ? "expired" : status === "expiringSoon" ? "expiring_soon" : "valid",
    });
  }
}

/** Whole hours between a ride's creation and now. */
export function hoursSince(date: Date) {
  return Math.max(0, Math.round((Date.now() - date.getTime()) / 3_600_000));
}
