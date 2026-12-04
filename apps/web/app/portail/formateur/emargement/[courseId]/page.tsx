import { dateLongue, fullName, heure } from "@trame/core";
import { and, attendance, db, eq } from "@trame/db";
import { Badge, Card, Empty } from "@trame/ui";
import { ChevronLeft, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireOrg } from "@/lib/session";
import { courseState, MODE_LABEL, ownCourse, rollOpen, rosterFor } from "../../_lib/data";
import { RollCall, type RollRow } from "../../_lib/forms";

export const metadata: Metadata = { title: "Appel du cours" };

const METHOD: Record<string, string> = { qr: "QR code", signature: "Signature manuscrite", manuel: "Saisi par le formateur" };

export default async function AppelPage({ params }: { params: Promise<{ courseId: string }> }) {
  const ctx = await requireOrg(["formateur"]);
  const { courseId } = await params;
  const own = await ownCourse(ctx, courseId);
  if (!own) notFound();
  const [roster, existing] = await Promise.all([
    rosterFor(ctx.org.id, own.c.sessionId),
    db.select().from(attendance).where(and(eq(attendance.organizationId, ctx.org.id), eq(attendance.courseId, own.c.id))),
  ]);
  const byLearner = new Map(existing.map((a) => [a.learnerId, a]));
  const now = new Date();
  const st = courseState(own.c, now);
  const editable = own.c.status !== "annulee" && rollOpen(own.c, now);
  const rows: RollRow[] = roster.map((l) => {
    const a = byLearner.get(l.id);
    let sig = "—";
    if (a && (a.status === "present" || a.status === "retard")) sig = `${METHOD[a.method ?? ""] ?? "Émargé"}${a.signedAt ? ` · ${heure(a.signedAt)}` : ""}`;
    else if (a?.status === "excuse" || a?.justification) sig = a.justification ? `Justificatif : ${a.justification}` : "Absence excusée";
    else if (a?.status === "absent") sig = a.employerNotifiedAt ? "Employeur prévenu" : "Absence signalée";
    const status = a?.status === "present" || a?.status === "retard" || a?.status === "absent" || a?.status === "excuse" ? a.status : null;
    return { id: l.id, name: fullName(l), sig, status, qr: a?.method === "qr" };
  });
  const date = dateLongue(own.c.startsAt);

  return (
    <>
      <Link className="small row g4" href="/portail/formateur/emargement" style={{ alignSelf: "flex-start" }}><ChevronLeft className="i i-sm" aria-hidden="true" />Tous les cours</Link>
      <div className="page-h">
        <div className="col g4">
          <span className="eyebrow">{date.charAt(0).toUpperCase() + date.slice(1)} · {heure(own.c.startsAt)} – {heure(own.c.endsAt)}</span>
          <h1 className="h1">{own.c.title}</h1>
        </div>
        <div className="row g8 wrap">
          <Badge tone={st.tone}>{st.label}</Badge>
          {own.c.status === "terminee" ? <Badge tone="emeraude" dot>Feuille signée</Badge> : null}
        </div>
      </div>
      <Card flush>
        <div className="card-h" style={{ padding: "18px 20px" }}>
          <div className="col g2">
            <h2 className="h3">Émargement — {own.c.module ?? own.c.title}</h2>
            <span className="xs muted">{own.f?.title ?? own.s.name} · {own.s.name} · {own.room?.name ?? MODE_LABEL[own.c.mode] ?? ""}</span>
          </div>
        </div>
        {rows.length ? (
          <RollCall courseId={own.c.id} rows={rows} editable={editable} closed={own.c.status === "terminee" || new Date(own.c.startsAt).getTime() > now.getTime()} />
        ) : (
          <div className="p20"><Empty icon={Users} title="Aucun apprenant dans ce groupe">Aucun apprenant n'est en formation dans ce groupe pour le moment.</Empty></div>
        )}
      </Card>
    </>
  );
}
