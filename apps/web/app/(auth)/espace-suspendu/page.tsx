import { homePathForRole, isStaff } from "@trame/core";
import { count, db, eq, member } from "@trame/db";
import { PauseCircle } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthScreen } from "@/lib/public/auth-ui";
import { getOrgContext, getSession } from "@/lib/session";
import { SignOutLink } from "../espaces/space-picker";

export const metadata: Metadata = { title: "Espace suspendu", robots: { index: false } };

export default async function EspaceSuspenduPage() {
  const ctx = await getOrgContext();
  if (!ctx) redirect((await getSession()) ? "/espaces" : "/connexion");
  const [{ n } = { n: 0 }] = await db.select({ n: count() }).from(member).where(eq(member.userId, ctx.user.id));
  const suspended = ctx.tenant.status === "suspendu";
  const staff = isStaff(ctx.role);

  if (!suspended) {
    return (
      <AuthScreen>
        <div className="col g6"><h1 className="h1">{ctx.org.name} est accessible</h1><p className="muted">Cet espace n'est pas suspendu : vous pouvez y accéder normalement.</p></div>
        <Link className="btn btn-primary btn-lg btn-block" href={homePathForRole(ctx.role)}>Ouvrir l'espace</Link>
      </AuthScreen>
    );
  }

  return (
    <AuthScreen footer={<p className="xs faint" style={{ maxWidth: 420, textAlign: "center" }}>Vos données ne sont pas supprimées : elles restent conservées et protégées pendant la suspension.</p>}>
      <span className="ic-box ic-soft-roi" aria-hidden="true" style={{ width: 44, height: 44 }}><PauseCircle className="i" /></span>
      <div className="col g6">
        <h1 className="h1">L'espace {ctx.org.name} est suspendu</h1>
        <p className="muted">
          {staff
            ? "L'accès à cet espace a été suspendu, en général à la suite d'un impayé ou à la demande de votre direction. Contactez le support trame pour le réactiver : la réactivation est immédiate une fois la situation régularisée."
            : `L'accès à l'espace de ${ctx.org.name} est momentanément suspendu. Votre parcours et vos documents sont conservés. Rapprochez-vous de votre centre de formation pour en savoir plus.`}
        </p>
      </div>
      <div className="col g10">
        {staff
          ? <a className="btn btn-primary btn-lg btn-block" href={`mailto:support@trame.re?subject=${encodeURIComponent(`Réactivation de l'espace ${ctx.org.name}`)}`}>Contacter le support trame</a>
          : ctx.tenant.email ? <a className="btn btn-primary btn-lg btn-block" href={`mailto:${ctx.tenant.email}`}>Écrire à {ctx.org.name}</a> : null}
        {staff ? <Link className="btn btn-lg btn-block" href="/tarifs">Voir les offres</Link> : null}
        {n > 1 ? <Link className="btn btn-lg btn-block" href="/espaces">Changer d'espace</Link> : null}
      </div>
      <div className="row" style={{ justifyContent: "center" }}><SignOutLink /></div>
    </AuthScreen>
  );
}
