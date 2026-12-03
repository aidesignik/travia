import type { ReactNode } from "react";
import { getLocale, getTranslations } from "next-intl/server";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { addWeeks, getMetricsReport, weekStartOf, type CompanyRow } from "@/lib/metrics";

type SearchParams = Record<string, string | string[] | undefined>;

const CARD = "rounded-panel border border-[var(--border-hairline)] bg-[var(--bg-panel)]";
// Headers may wrap onto two lines so the company table fits without
// scrolling; cells stay on one line.
const TH = "px-3 py-[10px] align-bottom text-left text-[12px] font-semibold leading-[1.3] text-[var(--ink-muted)]";
const TD = "px-3 py-3 text-[14px] tabular-nums text-[var(--ink-primary)] whitespace-nowrap";

function parseWeek(value: string | string[] | undefined): Date {
  const raw = Array.isArray(value) ? value[0] : value;
  const date = raw && /^\d{4}-\d{2}-\d{2}$/.test(raw) ? new Date(`${raw}T00:00:00Z`) : new Date();
  return weekStartOf(Number.isNaN(date.getTime()) ? new Date() : date);
}

const isoDay = (d: Date) => d.toISOString().slice(0, 10);

// Admin "Metrics" page — the weekly read-out of the product analytics:
// summary numbers, one row per company for the selected week, an 8-week
// trend, and the New ride form and assistant funnels.
export default async function AdminMetricsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const [t, locale, params] = await Promise.all([getTranslations("admin.metrics"), getLocale(), searchParams]);
  const weekStart = parseWeek(params.week);
  const report = await getMetricsReport(weekStart);
  const currentWeek = weekStartOf(new Date());
  const intlLocale = locale === "sr" ? "sr-Latn" : "en-GB";
  const day = new Intl.DateTimeFormat(intlLocale, { day: "numeric", month: "short", timeZone: "UTC" });
  const dayYear = new Intl.DateTimeFormat(intlLocale, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const weekLabel = `${day.format(weekStart)} – ${dayYear.format(addWeeks(weekStart, 1).getTime() - 86_400_000)}`;
  const isCurrent = weekStart.getTime() === currentWeek.getTime();
  const maxTrendRides = Math.max(1, ...report.companies.flatMap((c) => c.trend.map((w) => w.ridesCreated)));
  const { totals } = report;

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-extrabold tracking-[-0.02em] text-[var(--ink-primary)]">{t("title")}</h1>
          <p className="mt-1 max-w-[640px] text-[14px] text-[var(--ink-secondary)]">
            {t("subtitle")}{" "}
            {report.trackingSince ? t("trackingSince", { date: dayYear.format(report.trackingSince) }) : t("trackingNotStarted")}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <WeekLink week={addWeeks(weekStart, -1)} label={t("previousWeek")}>
            <ChevronLeft size={16} strokeWidth={1.9} aria-hidden />
          </WeekLink>
          <span className="min-w-[150px] text-center text-[14px] font-semibold text-[var(--ink-primary)]">
            {isCurrent ? `${t("thisWeek")} · ` : ""}
            {weekLabel}
          </span>
          <WeekLink week={addWeeks(weekStart, 1)} label={t("nextWeek")} disabled={isCurrent}>
            <ChevronRight size={16} strokeWidth={1.9} aria-hidden />
          </WeekLink>
        </div>
      </header>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label={t("cards.activeCompanies")} value={totals.activeCompanies} sub={t("cards.activeCompaniesSub", { total: totals.companies })} />
        <Stat label={t("cards.ridesCreated")} value={totals.ridesCreated} sub={t("cards.ridesCreatedSub", { assigned: totals.ridesAssigned })} />
        <Stat
          label={t("cards.doubleBookings")}
          value={totals.doubleBookingsCaught}
          sub={t("cards.doubleBookingsSub", { overridden: totals.warningsOverridden })}
        />
        <Stat
          label={t("cards.documentsEmailed")}
          value={totals.documentsEmailed}
          sub={t("cards.documentsEmailedSub", { renewed: totals.overdueRenewed })}
        />
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-[16px] font-semibold text-[var(--ink-primary)]">{t("companiesTitle")}</h2>
        {report.companies.length === 0 ? (
          <p className="text-[14px] text-[var(--ink-secondary)]">{t("noCompanies")}</p>
        ) : (
          <div className={`${CARD} overflow-x-auto`}>
            <table className="w-full border-collapse">
              <thead className="border-b border-[var(--border-hairline)]">
                <tr>
                  <th className={TH}>{t("columns.company")}</th>
                  <th className={`${TH} text-right`}>{t("columns.activeDays")}</th>
                  <th className={`${TH} text-right`}>{t("columns.rides")}</th>
                  <th className={`${TH} text-right`}>{t("columns.assigned")}</th>
                  <th className={`${TH} text-right`}>{t("columns.caught")}</th>
                  <th className={`${TH} text-right`}>{t("columns.messages")}</th>
                  <th className={`${TH} text-right`}>{t("columns.emailed")}</th>
                  <th className={`${TH} text-right`}>{t("columns.renewed")}</th>
                  <th className={TH}>{t("columns.lastActive")}</th>
                </tr>
              </thead>
              <tbody>
                {report.companies.map((c) => (
                  <tr key={c.id} className="border-b border-[var(--border-hairline)] last:border-b-0">
                    <td className="px-3 py-3">
                      <CompanyCell company={c} joined={t("joined", { date: dayYear.format(c.joinedAt) })} t={t} />
                    </td>
                    <td className={`${TD} text-right`}>
                      <DayDots days={c.week.activeDays} />
                    </td>
                    <Num value={c.week.ridesCreated} />
                    <td className={`${TD} text-right text-[var(--ink-secondary)]`}>
                      {c.week.ridesCreated ? `${c.week.ridesAssigned}/${c.week.ridesCreated}` : "–"}
                    </td>
                    <Num value={c.week.doubleBookingsCaught} />
                    <Num value={c.week.driverMessages} />
                    <Num value={c.week.documentsEmailed} />
                    <Num value={c.week.overdueRenewed} />
                    <td className={`${TD} text-[var(--ink-secondary)]`}>{c.lastActiveAt ? day.format(c.lastActiveAt) : t("never")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {report.companies.length > 0 ? (
        <section className="flex flex-col gap-3">
          <div>
            <h2 className="text-[16px] font-semibold text-[var(--ink-primary)]">{t("trendTitle")}</h2>
            <p className="text-[13px] text-[var(--ink-secondary)]">{t("trendHint")}</p>
          </div>
          <div className={`${CARD} overflow-x-auto`}>
            <table className="w-full border-collapse">
              <thead className="border-b border-[var(--border-hairline)]">
                <tr>
                  <th className={TH}>{t("columns.company")}</th>
                  {report.trendStarts.map((w) => (
                    <th key={w.toISOString()} className={`${TH} text-center`}>
                      {day.format(w)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {report.companies.map((c) => (
                  <tr key={c.id} className="border-b border-[var(--border-hairline)] last:border-b-0">
                    <td className="px-3 py-2 text-[14px] font-medium text-[var(--ink-primary)] whitespace-nowrap">{c.name}</td>
                    {c.trend.map((w, i) => {
                      const strength = w.ridesCreated ? 12 + Math.round((w.ridesCreated / maxTrendRides) * 48) : 0;
                      return (
                        <td key={i} className="px-1 py-[6px] text-center">
                          <span
                            className="inline-flex min-w-[64px] justify-center rounded-chip px-2 py-[6px] text-[13px] tabular-nums text-[var(--ink-primary)]"
                            style={{
                              background: strength
                                ? `color-mix(in srgb, var(--action-bg) ${strength}%, var(--bg-panel))`
                                : "var(--bg-subtle)",
                              color: strength > 40 ? "white" : undefined,
                            }}
                          >
                            {w.ridesCreated} · {w.activeDays}
                          </span>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      <section className="grid gap-4 md:grid-cols-2">
        <Panel title={t("formTitle")}>
          <Row label={t("formCreated")} value={report.newRideForm.created} />
          <Row label={t("formAbandoned")} value={report.newRideForm.abandoned} />
          <Row
            label={t("formMedian")}
            value={report.newRideForm.medianSecondsToCreate === null ? "–" : t("seconds", { count: report.newRideForm.medianSecondsToCreate })}
          />
        </Panel>
        <Panel title={t("assistantTitle")}>
          <Row label={t("assistantMessages")} value={report.assistant.messages} />
          <Row label={t("assistantDrafts")} value={report.assistant.draftsShown} />
          <Row label={t("assistantConfirmed")} value={report.assistant.confirmed} />
          <Row label={t("assistantEdited")} value={report.assistant.openedInForm} />
          <Row label={t("assistantRating")} value={`${report.assistant.ratedUp} / ${report.assistant.ratedDown}`} />
        </Panel>
      </section>

      <p className="text-[12px] text-[var(--ink-muted)]">{t("privacy")}</p>
    </div>
  );
}

function WeekLink({ week, label, disabled, children }: { week: Date; label: string; disabled?: boolean; children: ReactNode }) {
  const className =
    "flex h-9 w-9 items-center justify-center rounded-control border border-[var(--border-control)] bg-[var(--bg-panel)] text-[var(--ink-secondary)]";
  if (disabled) {
    return (
      <span aria-disabled="true" title={label} className={`${className} opacity-40`}>
        {children}
      </span>
    );
  }
  return (
    <Link
      href={`/admin/metrics?week=${isoDay(week)}`}
      aria-label={label}
      title={label}
      className={`${className} transition-colors duration-[.12s] ease-out hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]`}
    >
      {children}
    </Link>
  );
}

function Stat({ label, value, sub }: { label: string; value: number; sub: string }) {
  return (
    <div className={`${CARD} p-5`}>
      <p className="text-[13px] font-medium text-[var(--ink-secondary)]">{label}</p>
      <p className="mt-2 text-[24px] font-extrabold tabular-nums text-[var(--ink-primary)]">{value}</p>
      <p className="mt-1 text-[12px] text-[var(--ink-muted)]">{sub}</p>
    </div>
  );
}

function Num({ value }: { value: number }) {
  return <td className={`${TD} text-right ${value ? "" : "text-[var(--ink-disabled)]"}`}>{value || "–"}</td>;
}

// Seven dots, one per weekday, filled for each active day this week.
function DayDots({ days }: { days: number }) {
  return (
    <span className="inline-flex items-center gap-2" aria-label={`${days}/7`}>
      <span className="inline-flex gap-[3px]" aria-hidden>
        {Array.from({ length: 7 }, (_, i) => (
          <span
            key={i}
            className={`h-[7px] w-[7px] rounded-full ${i < days ? "bg-[var(--action-bg)]" : "bg-[var(--border-control)]"}`}
          />
        ))}
      </span>
      <span className={days ? "" : "text-[var(--ink-disabled)]"}>{days}</span>
    </span>
  );
}

function CompanyCell({
  company,
  joined,
  t,
}: {
  company: CompanyRow;
  joined: string;
  t: (key: "activated" | "notActivated" | "activatedHint") => string;
}) {
  return (
    <div className="flex min-w-[220px] flex-col gap-[2px]">
      <span className="text-[14px] font-medium text-[var(--ink-primary)]">{company.name}</span>
      <span className="flex items-center gap-2 whitespace-nowrap text-[12px] text-[var(--ink-secondary)]">
        {joined}
        <span
          title={t("activatedHint")}
          className={`whitespace-nowrap rounded-pill px-2 py-[1px] text-[11px] font-semibold ${
            company.activated
              ? "bg-[var(--status-completed-bg)] text-[var(--status-completed-text)]"
              : "bg-[var(--bg-subtle)] text-[var(--ink-secondary)]"
          }`}
        >
          {company.activated ? t("activated") : t("notActivated")}
        </span>
      </span>
    </div>
  );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className={`${CARD} p-5`}>
      <h2 className="mb-3 text-[16px] font-semibold text-[var(--ink-primary)]">{title}</h2>
      <dl className="flex flex-col divide-y divide-[var(--border-hairline)]">{children}</dl>
    </div>
  );
}

function Row({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="flex items-center justify-between py-2 text-[14px]">
      <dt className="text-[var(--ink-secondary)]">{label}</dt>
      <dd className="font-semibold tabular-nums text-[var(--ink-primary)]">{value}</dd>
    </div>
  );
}
