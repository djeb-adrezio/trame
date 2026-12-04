import { courseSignWindow, qrSvg, signedQrPath } from "@/lib/pedago/qr";
import { orgForApi } from "@/lib/session";
import { and, attendance, count, course, db, eq, inArray } from "@trame/db";
import type { NextRequest } from "next/server";

/**
 * QR code dynamique d'un cours (projection en salle) : renvoie l'image SVG,
 * l'URL signée valable 30 secondes et le nombre de présents déjà émargés.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ courseId: string }> }) {
  const ctx = await orgForApi("staff");
  if (!ctx) return Response.json({ error: "Accès refusé." }, { status: 401 });
  const { courseId } = await params;
  const [c] = await db.select({ id: course.id, qrToken: course.qrToken, startsAt: course.startsAt, endsAt: course.endsAt, status: course.status })
    .from(course).where(and(eq(course.id, courseId), eq(course.organizationId, ctx.org.id)));
  if (!c || !c.qrToken) return Response.json({ error: "Cours introuvable." }, { status: 404 });

  const origin = req.headers.get("x-forwarded-host") ? `${req.headers.get("x-forwarded-proto") ?? "https"}://${req.headers.get("x-forwarded-host")}` : req.nextUrl.origin;
  const { path, expiresAt } = signedQrPath(c.qrToken);
  const url = `${origin}${path}`;
  const [{ n } = { n: 0 }] = await db.select({ n: count() }).from(attendance).where(and(eq(attendance.courseId, c.id), inArray(attendance.status, ["present", "retard"])));
  return Response.json(
    { svg: await qrSvg(url), url, expiresAt, window: c.status === "annulee" ? "annule" : courseSignWindow(c), signed: n },
    { headers: { "Cache-Control": "no-store" } },
  );
}
