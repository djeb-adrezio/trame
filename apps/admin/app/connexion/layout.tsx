import { LogoMark } from "@trame/ui";
import { Clock, Globe, ShieldCheck } from "lucide-react";
import { headers } from "next/headers";

/** Mise en page des écrans d'accès (connexion, double facteur). */
export default async function AccessLayout({ children }: { children: React.ReactNode }) {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "127.0.0.1";
  const masked = ip.includes(".") ? ip.split(".").slice(0, 2).join(".") + ".xx.xx" : ip.replace(/:[^:]*:[^:]*$/, ":…");
  return (
    <div style={{ minHeight: "100vh", display: "flex", flexWrap: "wrap", background: "var(--bg)" }}>
      <aside style={{ flex: "1 1 480px", minHeight: "100vh", padding: 48, display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 40, borderRight: "1px solid var(--line)", background: "var(--bg-2)" }}>
        <div className="row g10">
          <LogoMark size={32} inverse />
          <span className="logo-word" style={{ fontSize: 22 }}>trame</span>
          <span className="logo-tag">Console</span>
        </div>
        <div className="col g16" style={{ maxWidth: 460 }}>
          <span className="eyebrow">Accès restreint</span>
          <h1 className="display" style={{ fontSize: 44, lineHeight: 1.05, fontWeight: 600 }}>Pilotez toute la plateforme depuis un seul endroit.</h1>
          <p className="muted" style={{ fontSize: 15 }}>Espaces clients, licences, recettes, trafic, infrastructure et support. Chaque action effectuée ici est signée et journalisée.</p>
        </div>
        <div className="col g12">
          <div className="row g10 small muted"><ShieldCheck className="i i-sm" />Double facteur obligatoire (code + application d’authentification)</div>
          <div className="row g10 small muted"><Globe className="i i-sm" />Adresse IP journalisée : {masked}</div>
          <div className="row g10 small muted"><Clock className="i i-sm" />Session limitée à 8 h</div>
        </div>
      </aside>
      <main style={{ flex: "1 1 520px", minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: "48px 24px" }}>
        {children}
      </main>
    </div>
  );
}
