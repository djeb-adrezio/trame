import { NextResponse, type NextRequest } from "next/server";
import { getMyLearner } from "@/lib/public/portal-data";
import { addDays, weekBounds } from "@/lib/public/time";
import { orgForApi } from "@/lib/session";
import { coursesBetween } from "../../_lib/data";

function icsDate(d: Date): string {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}
function esc(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
}

/** Export iCalendar des cours (semaine en cours + 5 semaines). */
export async function GET(req: NextRequest) {
  const ctx = await orgForApi(["apprenant"]);
  if (!ctx) return NextResponse.redirect(new URL("/connexion?retour=/portail/apprenant/planning", req.url));
  const me = await getMyLearner(ctx);
  if (!me) return new NextResponse("Aucune fiche apprenant reliée à ce compte.", { status: 404 });
  const { start } = weekBounds(0);
  const rows = await coursesBetween(ctx, me, start, addDays(start, 42));
  const now = icsDate(new Date());
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//trame//Planning apprenant//FR", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    `X-WR-CALNAME:${esc(`${ctx.org.name} — mes cours`)}`, "X-WR-TIMEZONE:Indian/Reunion",
  ];
  for (const r of rows) {
    if (r.c.status === "annulee") continue;
    lines.push(
      "BEGIN:VEVENT", `UID:${r.c.id}@trame`, `DTSTAMP:${now}`, `DTSTART:${icsDate(r.c.startsAt)}`, `DTEND:${icsDate(r.c.endsAt)}`,
      `SUMMARY:${esc(r.c.title)}`,
      `LOCATION:${esc(r.c.mode === "distanciel" ? "À distance" : [r.roomName, me.site?.name].filter(Boolean).join(", ") || ctx.org.name)}`,
      `DESCRIPTION:${esc([r.c.module, r.c.trainerName ? `Formateur : ${r.c.trainerName}` : null].filter(Boolean).join("\n"))}`,
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return new Response(lines.join("\r\n"), {
    headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'attachment; filename="mes-cours.ics"', "Cache-Control": "private, no-store" },
  });
}
