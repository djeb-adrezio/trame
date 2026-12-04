import { COMMUNES_REUNION, DEFAULT_MODULES, MODULES } from "@trame/core";
import { Logo } from "@trame/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { CENTRE_TYPES } from "@/lib/public/tenants";
import { getSession } from "@/lib/session";
import { TrialForm } from "./trial-form";

export const metadata: Metadata = {
  title: "Essai gratuit",
  description: "Créez l'espace de votre CFA ou organisme de formation et essayez trame gratuitement pendant 14 jours, sans carte bancaire.",
};

export default async function EssaiPage() {
  const s = await getSession();
  const end = new Intl.DateTimeFormat("fr-FR", { timeZone: "Indian/Reunion", day: "numeric", month: "long", year: "numeric" }).format(new Date(Date.now() + 14 * 86_400_000));
  const modules = DEFAULT_MODULES.essai.map((m) => MODULES[m]);
  return (
    <div className="t-root" style={{ minHeight: "100vh", background: "var(--bg-2)", display: "flex", flexDirection: "column", alignItems: "center", padding: "36px 20px 56px", gap: 24 }}>
      <header className="row between wrap g12" style={{ width: "100%", maxWidth: 880 }}>
        <Link href="/" aria-label="trame, accueil" style={{ color: "inherit" }}><Logo tag="Essai gratuit" /></Link>
        {s ? <span className="small muted">Connecté : {s.user.email}</span> : <Link className="small" href="/connexion?retour=%2Fessai">J'ai déjà un compte</Link>}
      </header>
      <TrialForm
        signedIn={s ? { name: s.user.name, email: s.user.email } : null}
        communes={COMMUNES_REUNION.map((c) => ({ name: c.name, region: c.region }))}
        types={CENTRE_TYPES}
        endDate={end}
        modules={modules}
      />
      <p className="xs faint" style={{ maxWidth: 560, textAlign: "center" }}>Sans carte bancaire, sans engagement. À la fin de l'essai, choisissez une offre depuis la page Tarifs : vos données sont conservées.</p>
    </div>
  );
}
