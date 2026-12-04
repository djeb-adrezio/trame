"use client";
import { initiales } from "@trame/core";
import { Badge, Spinner, type Tone } from "@trame/ui";
import { ChevronRight, Mail } from "lucide-react";
import Link from "next/link";
import { useState, type CSSProperties } from "react";
import { authClient, organization } from "@/lib/auth-client";
import { authErrorMessage } from "@/lib/public/auth-ui";
import { setPreferredSpace } from "@/lib/public/spaces";

export type SpaceItem = { orgId: string; name: string; meta: string; role: string; badge: { label: string; tone: Tone } | null; href: string };
export type PendingInvite = { id: string; orgName: string; inviter: string; role: string };

export function SpacePicker({ items, invites, preferred }: { items: SpaceItem[]; invites: PendingInvite[]; preferred: string | null }) {
  const [remember, setRemember] = useState(!!preferred);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function open(item: SpaceItem) {
    setBusy(item.orgId); setError(null);
    const { error: err } = await organization.setActive({ organizationId: item.orgId });
    if (err) { setBusy(null); setError(authErrorMessage(err, "Impossible d'ouvrir cet espace pour le moment.")); return; }
    setPreferredSpace(remember ? item.orgId : null);
    window.location.assign(item.href);
  }

  return (
    <div className="col g16">
      {error ? <div className="alert alert-rouge" role="alert">{error}</div> : null}
      {items.length ? (
        <ul className="ios-group inset-icon" style={{ "--ios-inset": "68px" } as CSSProperties} aria-label="Vos espaces">
          {items.map((s) => (
            <li key={s.orgId}>
              <button type="button" className="ios-row" onClick={() => open(s)} disabled={!!busy} aria-busy={busy === s.orgId || undefined}
                style={{ gap: 12, minHeight: 72, cursor: busy ? "progress" : "pointer", ...(preferred === s.orgId ? { boxShadow: "inset 3px 0 0 var(--ink)" } : {}) }}>
                <span className="avatar avatar-sq avatar-ink" style={{ width: 40, height: 40, borderRadius: 11, fontSize: 13 }} aria-hidden="true">{initiales(s.name)}</span>
                <span className="col grow" style={{ minWidth: 0 }}>
                  <span className="strong">{s.name}</span>
                  <span className="small muted">{s.meta}</span>
                  <span className="xs faint">Vous y êtes : {s.role}</span>
                </span>
                {s.badge ? <Badge tone={s.badge.tone}>{s.badge.label}</Badge> : null}
                {busy === s.orgId ? <Spinner /> : <ChevronRight className="i ios-chev" style={{ marginLeft: 0 }} aria-hidden="true" />}
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {invites.length ? (
        <section className="col" aria-labelledby="invitations">
          <h2 id="invitations" className="ios-group-title">Invitations en attente</h2>
          <ul className="ios-group inset-icon">
            {invites.map((i) => (
              <li key={i.id}>
                <div className="ios-row wrap">
                  <span className="ic-box ic-soft-mauve" aria-hidden="true"><Mail className="i" /></span>
                  <div className="col grow" style={{ minWidth: 180 }}>
                    <span className="strong">{i.orgName}</span>
                    <span className="small muted">{i.inviter} vous invite{i.role ? ` comme ${i.role.toLowerCase()}` : ""}.</span>
                  </div>
                  <Link className="btn btn-primary btn-sm" href={`/invitation/${i.id}`}>Voir l'invitation</Link>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {items.length > 1 ? (
        <label className="check">
          <input type="checkbox" checked={remember} onChange={(e) => { setRemember(e.target.checked); if (!e.target.checked) setPreferredSpace(null); }} />
          Ouvrir directement cet espace la prochaine fois
        </label>
      ) : null}
    </div>
  );
}

export function SignOutLink() {
  const [pending, setPending] = useState(false);
  return (
    <button type="button" className="btn btn-ghost btn-sm" disabled={pending}
      onClick={async () => { setPending(true); await authClient.signOut(); window.location.assign("/connexion"); }}>
      {pending ? "Déconnexion…" : "Se déconnecter"}
    </button>
  );
}
