import { courseSignWindow, verifyQr } from "@/lib/pedago/qr";
import { fmtYmd, heureFr, ymdOf } from "@/lib/pedago/time";
import { getSession } from "@/lib/session";
import { and, attendance, course, db, eq, formation, learner, organization, room, site, trainingSession } from "@trame/db";
import { Logo } from "@trame/ui";
import { AlertTriangle, CalendarClock, Check, Clock, MapPin, QrCode, UserX } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: "Émargement", robots: { index: false, follow: false } };

type Props = { params: Promise<{ token: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

/** Retard au-delà de 10 minutes après le début du cours. */
const LATE_AFTER_MS = 10 * 60_000;

export default async function SignPage({ params, searchParams }: Props) {
  const { token } = await params;
  const sp = await searchParams;
  const t = typeof sp.t === "string" ? sp.t : undefined;
  const s = typeof sp.s === "string" ? sp.s : undefined;

  const [c] = await db
    .select({ course, sessionName: trainingSession.name, formationTitle: formation.title, orgName: organization.name, roomName: room.name, siteName: site.name })
    .from(course)
    .innerJoin(trainingSession, eq(trainingSession.id, course.sessionId))
    .innerJoin(formation, eq(formation.id, trainingSession.formationId))
    .innerJoin(organization, eq(organization.id, course.organizationId))
    .leftJoin(room, eq(room.id, course.roomId))
    .leftJoin(site, eq(site.id, room.siteId))
    .where(eq(course.qrToken, token))
    .limit(1);

  if (!c) return <Screen tone="rouge" icon={<QrCode className="i i-lg" />} title="QR code inconnu">Ce QR code ne correspond à aucun cours. Rescannez le code projeté en salle.</Screen>;

  const check = verifyQr(token, t, s);
  if (check === "invalide") return <Screen tone="rouge" icon={<QrCode className="i i-lg" />} title="QR code invalide">Ce lien d&apos;émargement n&apos;est pas valide. Scannez directement le QR code projeté par votre formateur.</Screen>;

  if (check === "expire") return <Screen tone="rouge" icon={<Clock className="i i-lg" />} title="QR code expiré">Le code change toutes les 30 secondes. Rescannez le QR code affiché en salle pour émarger.</Screen>;

  const session = await getSession();
  if (!session) {
    const retour = `/emargement/${encodeURIComponent(token)}?t=${encodeURIComponent(t!)}&s=${encodeURIComponent(s!)}`;
    redirect(`/connexion?retour=${encodeURIComponent(retour)}`);
  }


  const info = <CourseInfo c={c} />;
  const [me] = await db.select({ id: learner.id, firstName: learner.firstName, sessionId: learner.sessionId })
    .from(learner).where(and(eq(learner.userId, session.user.id), eq(learner.organizationId, c.course.organizationId))).limit(1);
  if (!me) return <Screen tone="rouge" icon={<UserX className="i i-lg" />} title="Vous n'êtes pas inscrit à ce cours" info={info}>Ce QR code est réservé aux apprenants de la session. Vérifiez que vous êtes connecté avec votre compte apprenant ({session.user.email}).</Screen>;
  if (me.sessionId !== c.course.sessionId) return <Screen tone="rouge" icon={<UserX className="i i-lg" />} title="Ce cours ne fait pas partie de votre session" info={info}>Rapprochez-vous de votre formateur : il pourra vous émarger manuellement si vous suivez exceptionnellement ce cours.</Screen>;
  if (c.course.status === "annulee") return <Screen tone="rouge" icon={<CalendarClock className="i i-lg" />} title="Ce cours est annulé" info={info}>Aucun émargement n&apos;est nécessaire.</Screen>;

  const now = Date.now();
  const window = courseSignWindow(c.course, now);
  if (window === "avant") return <Screen tone="roi" icon={<Clock className="i i-lg" />} title={`L'émargement ouvre à ${heureFr(new Date(c.course.startsAt.getTime() - 15 * 60_000))}`} info={info}>Vous pourrez émarger 15 minutes avant le début du cours. Rescannez le QR code à ce moment-là.</Screen>;
  if (window === "apres") return <Screen tone="rouge" icon={<CalendarClock className="i i-lg" />} title="L'émargement de ce cours est fermé" info={info}>Le cours s&apos;est terminé à {heureFr(c.course.endsAt)}. Si vous étiez présent, signalez-le à votre formateur.</Screen>;

  const [existing] = await db.select().from(attendance).where(and(eq(attendance.courseId, c.course.id), eq(attendance.learnerId, me.id))).limit(1);
  if (existing && (existing.status === "present" || existing.status === "retard") && existing.signedAt) {
    return <Screen tone="emeraude" icon={<Check className="i i-lg" />} title={`Vous avez déjà émargé à ${heureFr(existing.signedAt)}`} info={info}>Votre présence est bien enregistrée{existing.status === "retard" ? " (arrivée en retard)" : ""}. Bon cours, {me.firstName} !</Screen>;
  }
  const status = now > c.course.startsAt.getTime() + LATE_AFTER_MS ? "retard" : "present";
  const signedAt = new Date(now);
  await db.insert(attendance)
    .values({ organizationId: c.course.organizationId, courseId: c.course.id, learnerId: me.id, status, method: "qr", signedAt })
    .onConflictDoUpdate({ target: [attendance.courseId, attendance.learnerId], set: { status, method: "qr", signedAt } });

  return (
    <Screen tone="emeraude" icon={<Check className="i i-lg" />} title={`Présence enregistrée à ${heureFr(signedAt)}`} info={info}>
      {status === "retard" ? "Votre arrivée est notée en retard. " : ""}Merci {me.firstName}, votre émargement par QR code est signé et horodaté. Bon cours !
    </Screen>
  );
}

function CourseInfo({ c }: { c: { course: typeof course.$inferSelect; sessionName: string; formationTitle: string; orgName: string; roomName: string | null; siteName: string | null } }) {
  return (
    <div className="card-sunk col g6" style={{ textAlign: "left" }}>
      <span className="eyebrow">{c.orgName}</span>
      <span className="strong">{c.course.title}</span>
      <span className="small muted">{c.sessionName}</span>
      <span className="small row g6"><CalendarClock className="i i-sm" /><span>{fmtYmd(ymdOf(c.course.startsAt), { weekday: "long", day: "numeric", month: "long" })}</span> · {heureFr(c.course.startsAt)} – {heureFr(c.course.endsAt)}</span>
      <span className="small row g6"><MapPin className="i i-sm" />{c.course.mode === "distanciel" ? "Classe virtuelle" : [c.siteName, c.roomName].filter(Boolean).join(", ") || "Salle à préciser"}{c.course.trainerName ? ` · ${c.course.trainerName}` : ""}</span>
    </div>
  );
}

function Screen({ tone, icon, title, children, info }: { tone: "emeraude" | "rouge" | "roi"; icon: ReactNode; title: string; children: ReactNode; info?: ReactNode }) {
  return (
    <main className="t-root ios ios-bg auth-screen">
      <div className="col g20" style={{ width: "min(440px, 100%)" }}>
        <div className="row center anim-fade"><Logo /></div>
        <section className="glass-card auth-card anim-rise-lg" style={{ textAlign: "center", alignItems: "stretch", gap: 16, padding: 28 }} aria-live="polite">
          <span className={`ic-box ic-${tone} anim-pop anim-d2`} style={{ width: 72, height: 72, borderRadius: 22, alignSelf: "center", boxShadow: "var(--sh-soft)" }}>{icon}</span>
          <h1 className="h2">{title}</h1>
          <p className="muted">{children}</p>
          {info}
          <Link href="/portail/apprenant" className="btn btn-lg btn-block">Aller à mon espace</Link>
        </section>
        {tone === "rouge" ? <p className="xs faint row g6 center"><AlertTriangle className="i i-sm" />Besoin d&apos;aide ? Votre formateur peut vous émarger manuellement.</p> : null}
      </div>
    </main>
  );
}
