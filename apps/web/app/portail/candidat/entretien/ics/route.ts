import { NextResponse, type NextRequest } from "next/server";
import { getMyLearner } from "@/lib/public/portal-data";
import { orgForApi } from "@/lib/session";
import { myApplications } from "../../_lib/data";

const ics = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");

/** Entretien de motivation au format iCalendar. */
export async function GET(req: NextRequest) {
  const ctx = await orgForApi(["candidat"]);
  if (!ctx) return NextResponse.redirect(new URL("/connexion?retour=/portail/candidat", req.url));
  const me = await getMyLearner(ctx);
  const app = me ? (await myApplications(ctx, me)).find((a) => a.a.interviewAt) : null;
  if (!app?.a.interviewAt) return new NextResponse("Aucun entretien programmé.", { status: 404 });
  const start = new Date(app.a.interviewAt);
  const end = new Date(start.getTime() + 30 * 60_000);
  const body = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//trame//Entretien candidat//FR", "METHOD:PUBLISH",
    "BEGIN:VEVENT", `UID:${app.a.id}-entretien@trame`, `DTSTAMP:${ics(new Date())}`, `DTSTART:${ics(start)}`, `DTEND:${ics(end)}`,
    `SUMMARY:${esc(`Entretien de motivation — ${ctx.org.name}`)}`,
    `LOCATION:${esc(app.site?.name ?? ctx.org.name)}`,
    `DESCRIPTION:${esc(`Candidature : ${app.f.title}`)}`,
    "END:VEVENT", "END:VCALENDAR",
  ].join("\r\n");
  return new Response(body, { headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'attachment; filename="entretien.ics"', "Cache-Control": "private, no-store" } });
}
