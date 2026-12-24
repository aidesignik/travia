import { NextResponse } from "next/server";
import { requireApiRole } from "@/auth/api";
import { prisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/rateLimit";
import { recordClientEvent } from "@/lib/analytics";
import { CLIENT_EVENT_SCHEMAS, type ClientEventName } from "@/lib/analyticsEvents";

const LIMIT = 120;
const WINDOW_MS = 60_000;

// Browser-side analytics events (see lib/trackEvent.ts). Only the events in
// CLIENT_EVENT_SCHEMAS are accepted, each with its own validated props, so
// this can't become a way to store arbitrary data. Always answers 204 for
// a valid request — the caller never waits on or reacts to analytics.
export async function POST(request: Request) {
  const { session, error } = await requireApiRole("CARRIER");
  if (error) return error;

  const body = (await request.json().catch(() => null)) as { name?: unknown; props?: unknown } | null;
  const name = typeof body?.name === "string" && body.name in CLIENT_EVENT_SCHEMAS ? (body.name as ClientEventName) : null;
  if (!name) return NextResponse.json({ error: "UNKNOWN_EVENT" }, { status: 400 });
  const parsed = CLIENT_EVENT_SCHEMAS[name].safeParse(body?.props ?? {});
  if (!parsed.success) return NextResponse.json({ error: "INVALID_PROPS" }, { status: 400 });

  const { allowed } = await checkRateLimit(`events:${session.user.id}`, LIMIT, WINDOW_MS);
  if (!allowed) return new NextResponse(null, { status: 204 });

  const carrier = await prisma.carrier.findUnique({ where: { userId: session.user.id }, select: { id: true } });
  await recordClientEvent(name, { carrierId: carrier?.id, userId: session.user.id }, parsed.data);
  return new NextResponse(null, { status: 204 });
}
