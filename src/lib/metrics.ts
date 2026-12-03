import { prisma } from "@/lib/prisma";

// Numbers for the admin Metrics page. Two sources:
// - existing tables, which already hold history since launch: rides created
//   (Ride.createdAt), vehicles/drivers added, documents emailed
//   (Document.emailedAt) — so the trend isn't empty on day one;
// - AnalyticsEvent rows (lib/analytics.ts), for everything only the new
//   tracking can see: active days, double-bookings caught, driver messages,
//   expired documents renewed, the New ride form and the assistant.
// Weeks run Monday–Sunday in UTC.

const DAY_MS = 86_400_000;
export const TREND_WEEKS = 8;

export function weekStartOf(date: Date): Date {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  return new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * DAY_MS);
}

export function addWeeks(date: Date, weeks: number): Date {
  return new Date(date.getTime() + weeks * 7 * DAY_MS);
}

export interface CompanyWeek {
  activeDays: number;
  ridesCreated: number;
  ridesAssigned: number;
  doubleBookingsCaught: number;
  warningsOverridden: number;
  driverMessages: number;
  documentsEmailed: number;
  overdueRenewed: number;
}

export interface CompanyRow {
  id: string;
  name: string;
  joinedAt: Date;
  activated: boolean;
  lastActiveAt: Date | null;
  week: CompanyWeek;
  /** Oldest first; TREND_WEEKS entries ending with the selected week. */
  trend: Array<{ ridesCreated: number; activeDays: number }>;
}

export interface MetricsReport {
  weekStart: Date;
  trendStarts: Date[];
  trackingSince: Date | null;
  companies: CompanyRow[];
  totals: CompanyWeek & { activeCompanies: number; companies: number };
  newRideForm: { created: number; abandoned: number; medianSecondsToCreate: number | null };
  assistant: {
    messages: number;
    draftsShown: number;
    confirmed: number;
    openedInForm: number;
    ratedUp: number;
    ratedDown: number;
  };
}

function emptyWeek(): CompanyWeek {
  return {
    activeDays: 0,
    ridesCreated: 0,
    ridesAssigned: 0,
    doubleBookingsCaught: 0,
    warningsOverridden: 0,
    driverMessages: 0,
    documentsEmailed: 0,
    overdueRenewed: 0,
  };
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

const prop = (props: unknown, key: string) => (props && typeof props === "object" ? (props as Record<string, unknown>)[key] : undefined);

export async function getMetricsReport(selectedWeekStart: Date): Promise<MetricsReport> {
  const weekStart = weekStartOf(selectedWeekStart);
  const weekEnd = addWeeks(weekStart, 1);
  const trendStarts = Array.from({ length: TREND_WEEKS }, (_, i) => addWeeks(weekStart, i - (TREND_WEEKS - 1)));
  const windowStart = trendStarts[0];
  const inWeek = (d: Date) => d >= weekStart && d < weekEnd;
  const trendIndex = (d: Date) => {
    if (d < windowStart || d >= weekEnd) return -1;
    return Math.floor((d.getTime() - windowStart.getTime()) / (7 * DAY_MS));
  };

  const [carriers, rides, emailedDocs, events, firstEvent, lastActive] = await Promise.all([
    prisma.carrier.findMany({
      where: { status: "APPROVED" },
      select: {
        id: true,
        companyName: true,
        createdAt: true,
        vehicles: { select: { createdAt: true } },
        drivers: { select: { createdAt: true } },
      },
      orderBy: { createdAt: "asc" },
    }),
    prisma.ride.findMany({
      where: { carrierId: { not: null } },
      select: { carrierId: true, createdAt: true, vehicleId: true, driverId: true },
    }),
    prisma.document.findMany({
      where: { emailedAt: { gte: windowStart, lt: weekEnd } },
      select: { emailedAt: true, ride: { select: { carrierId: true } } },
    }),
    prisma.analyticsEvent.findMany({
      where: { createdAt: { gte: windowStart, lt: weekEnd } },
      select: { name: true, carrierId: true, props: true, createdAt: true },
    }),
    prisma.analyticsEvent.findFirst({ orderBy: { createdAt: "asc" }, select: { createdAt: true } }),
    prisma.analyticsEvent.groupBy({ by: ["carrierId"], where: { name: "active_day" }, _max: { createdAt: true } }),
  ]);

  const rows = new Map<string, CompanyRow>();
  for (const c of carriers) {
    // Activated: within 7 days of joining, a vehicle and a driver added and
    // at least 3 rides created.
    const by = new Date(c.createdAt.getTime() + 7 * DAY_MS);
    const ridesInFirstWeek = rides.filter((r) => r.carrierId === c.id && r.createdAt <= by).length;
    rows.set(c.id, {
      id: c.id,
      name: c.companyName,
      joinedAt: c.createdAt,
      activated: c.vehicles.some((v) => v.createdAt <= by) && c.drivers.some((d) => d.createdAt <= by) && ridesInFirstWeek >= 3,
      lastActiveAt: lastActive.find((l) => l.carrierId === c.id)?._max.createdAt ?? null,
      week: emptyWeek(),
      trend: trendStarts.map(() => ({ ridesCreated: 0, activeDays: 0 })),
    });
  }

  for (const r of rides) {
    const row = r.carrierId ? rows.get(r.carrierId) : undefined;
    if (!row) continue;
    const i = trendIndex(r.createdAt);
    if (i >= 0) row.trend[i].ridesCreated += 1;
    if (inWeek(r.createdAt)) {
      row.week.ridesCreated += 1;
      if (r.vehicleId && r.driverId) row.week.ridesAssigned += 1;
    }
  }

  for (const d of emailedDocs) {
    const row = d.ride.carrierId ? rows.get(d.ride.carrierId) : undefined;
    if (row && d.emailedAt && inWeek(d.emailedAt)) row.week.documentsEmailed += 1;
  }

  // Active days are distinct calendar days per company (several users
  // active on the same day count once).
  const activeDays = new Set<string>();
  const formSeconds: number[] = [];
  const report: MetricsReport = {
    weekStart,
    trendStarts,
    trackingSince: firstEvent?.createdAt ?? null,
    companies: [],
    totals: { ...emptyWeek(), activeCompanies: 0, companies: rows.size },
    newRideForm: { created: 0, abandoned: 0, medianSecondsToCreate: null },
    assistant: { messages: 0, draftsShown: 0, confirmed: 0, openedInForm: 0, ratedUp: 0, ratedDown: 0 },
  };

  for (const e of events) {
    const row = e.carrierId ? rows.get(e.carrierId) : undefined;
    if (e.name === "active_day" && row) {
      const key = `${row.id}:${e.createdAt.toISOString().slice(0, 10)}`;
      if (!activeDays.has(key)) {
        activeDays.add(key);
        const i = trendIndex(e.createdAt);
        if (i >= 0) row.trend[i].activeDays += 1;
        if (inWeek(e.createdAt)) row.week.activeDays += 1;
      }
      continue;
    }
    if (!inWeek(e.createdAt)) continue;
    switch (e.name) {
      case "availability_warning":
        if (row) row.week[prop(e.props, "outcome") === "declined" ? "doubleBookingsCaught" : "warningsOverridden"] += 1;
        break;
      case "driver_message_sent":
        if (row) row.week.driverMessages += 1;
        break;
      case "expiry_date_updated": {
        const before = prop(e.props, "status_before");
        if (row && (before === "expired" || before === "expiring_soon")) row.week.overdueRenewed += 1;
        break;
      }
      case "new_ride_form":
        if (prop(e.props, "outcome") === "created") {
          report.newRideForm.created += 1;
          const s = prop(e.props, "seconds_open");
          if (typeof s === "number") formSeconds.push(s);
        } else report.newRideForm.abandoned += 1;
        break;
      case "ride_created":
        if (prop(e.props, "source") === "assistant") report.assistant.confirmed += 1;
        break;
      case "assistant_message_sent":
        report.assistant.messages += 1;
        break;
      case "assistant_draft_shown":
        report.assistant.draftsShown += 1;
        break;
      case "assistant_draft_edited":
        report.assistant.openedInForm += 1;
        break;
      case "assistant_feedback":
        report.assistant[prop(e.props, "rating") === "up" ? "ratedUp" : "ratedDown"] += 1;
        break;
    }
  }
  report.newRideForm.medianSecondsToCreate = median(formSeconds);

  report.companies = [...rows.values()].sort(
    (a, b) => b.week.activeDays - a.week.activeDays || b.week.ridesCreated - a.week.ridesCreated || a.name.localeCompare(b.name),
  );
  for (const row of report.companies) {
    const keys = Object.keys(row.week) as Array<keyof CompanyWeek>;
    for (const k of keys) report.totals[k] += row.week[k];
    if (row.week.activeDays > 0 || row.week.ridesCreated > 0) report.totals.activeCompanies += 1;
  }
  return report;
}
