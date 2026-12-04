"use client";
import { Button, cn } from "@trame/ui";
import { Ban, Check, Copy, Download, KeyRound, Pause, Play } from "lucide-react";
import { useId, useState, type ChangeEvent, type ComponentProps } from "react";
import { ActionForm, ConfirmButton, SubmitButton, type Result } from "@/components/ui";
import { useToast } from "@/components/toast";

/* ---------- Confirmation avec icône (les icônes ne traversent pas la frontière serveur → client) ---------- */
const ICONS = { pause: Pause, play: Play, ban: Ban } as const;
export function IconConfirm({ icon, ...rest }: Omit<ComponentProps<typeof ConfirmButton>, "icon"> & { icon: keyof typeof ICONS }) {
  return <ConfirmButton {...rest} icon={ICONS[icon]} />;
}

/* ---------- Copier une clé (ou une liste) ---------- */
export function CopyButton({ text, label = "Copier la clé", children, size = "sm" }: { text: string; label?: string; children?: React.ReactNode; size?: "sm" | "md" }) {
  const toast = useToast();
  const [done, setDone] = useState(false);
  return (
    <Button size={size} variant={children ? "default" : "ghost"} iconOnly={!children} icon={done ? Check : Copy} aria-label={label} title={label}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          window.setTimeout(() => setDone(false), 1500);
          toast.success(text.includes("\n") ? "Clés copiées dans le presse-papiers" : "Clé copiée dans le presse-papiers");
        } catch {
          toast.error("Copie impossible", "Votre navigateur a refusé l’accès au presse-papiers.");
        }
      }}>
      {children}
    </Button>
  );
}

/* ---------- Liste déroulante qui applique le filtre aussitôt ---------- */
export function AutoSubmitSelect({ name, value, label, options, width = 150 }: { name: string; value: string; label: string; options: { value: string; label: string }[]; width?: number }) {
  return (
    <select name={name} defaultValue={value} aria-label={label} className="select" style={{ width, height: 34 }}
      onChange={(e: ChangeEvent<HTMLSelectElement>) => e.currentTarget.form?.requestSubmit()}>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

/* ---------- Génération de clés (unitaire ou en lot) ---------- */
type PlanInfo = { value: string; label: string; seats: number; desktop: number };
export function GenerateKeys({ action, plans, orgs, channels }: {
  action: (fd: FormData) => Promise<Result>;
  plans: PlanInfo[];
  orgs: { id: string; name: string }[];
  channels: { value: string; label: string }[];
}) {
  const id = useId();
  const [mode, setMode] = useState<"unitaire" | "lot">("lot");
  const [quantite, setQuantite] = useState("10");
  const [plan, setPlan] = useState("pro");
  const def = plans.find((p) => p.value === plan) ?? plans[0]!;
  const [sieges, setSieges] = useState(String(def.seats));
  const [postes, setPostes] = useState(String(def.desktop));
  const [duree, setDuree] = useState("12m");
  const [activation, setActivation] = useState<"auto" | "rattacher" | "manuel">("auto");
  const [last, setLast] = useState<{ keys: string[]; lot: string | null } | null>(null);

  const n = mode === "unitaire" ? 1 : Math.max(0, Math.min(200, Math.floor(Number(quantite) || 0)));
  const changePlan = (p: string) => {
    setPlan(p);
    const d = plans.find((x) => x.value === p);
    if (d) { setSieges(String(d.seats)); setPostes(String(d.desktop)); }
  };

  return (
    <div className="card" style={{ gap: 16 }}>
      <div className="card-h">
        <h2 className="h3">Générer des clés</h2>
        <div className="seg" role="group" aria-label="Mode de génération">
          <button type="button" className={cn(mode === "unitaire" && "on")} aria-pressed={mode === "unitaire"} onClick={() => setMode("unitaire")}>Unitaire</button>
          <button type="button" className={cn(mode === "lot" && "on")} aria-pressed={mode === "lot"} onClick={() => setMode("lot")}>Lot</button>
        </div>
      </div>
      <ActionForm action={action} reset={false} className="col g12" onDone={(r) => {
        if (r.ok && r.data && typeof r.data === "object" && "keys" in r.data) setLast(r.data as { keys: string[]; lot: string | null });
      }}>
        <input type="hidden" name="mode" value={mode} />
        <div className="field">
          <label className="label" htmlFor={`${id}-lot`}>Étiquette du lot{mode === "unitaire" ? " (facultatif)" : ""}</label>
          <input id={`${id}-lot`} name="lot" className="input" maxLength={80} placeholder={mode === "lot" ? "Ex. Salon Educ’Run 2026" : "Ex. Vente directe — Kour Formation"} />
        </div>
        <div className="grid" style={{ gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 12 }}>
          {mode === "lot" ? (
            <div className="field">
              <label className="label" htmlFor={`${id}-q`}>Nombre de clés</label>
              <input id={`${id}-q`} name="quantite" className="input num" type="number" min={1} max={200} required value={quantite} onChange={(e) => setQuantite(e.target.value)} aria-describedby={`${id}-qh`} />
              <span className="hint" id={`${id}-qh`}>De 1 à 200</span>
            </div>
          ) : <input type="hidden" name="quantite" value="1" />}
          <div className="field">
            <label className="label" htmlFor={`${id}-p`}>Plan</label>
            <select id={`${id}-p`} name="plan" className="select" value={plan} onChange={(e) => changePlan(e.target.value)}>
              {plans.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
            </select>
          </div>
          <div className="field">
            <label className="label" htmlFor={`${id}-s`}>Sièges équipe</label>
            <input id={`${id}-s`} name="sieges" className="input num" type="number" min={1} max={10000} required value={sieges} onChange={(e) => setSieges(e.target.value)} />
          </div>
          <div className="field">
            <label className="label" htmlFor={`${id}-a`}>Postes desktop par clé</label>
            <input id={`${id}-a`} name="postes" className="input num" type="number" min={0} max={1000} required value={postes} onChange={(e) => setPostes(e.target.value)} />
          </div>
          <div className="field">
            <label className="label" htmlFor={`${id}-d`}>Expiration</label>
            <select id={`${id}-d`} name="duree" className="select" value={duree} onChange={(e) => setDuree(e.target.value)}>
              <option value="30j">Essai 30 jours</option>
              <option value="12m">12 mois</option>
              <option value="24m">24 mois</option>
              <option value="36m">36 mois</option>
              <option value="date">Date précise…</option>
              <option value="aucune">Sans expiration</option>
            </select>
          </div>
          <div className="field">
            <label className="label" htmlFor={`${id}-c`}>Canal</label>
            <select id={`${id}-c`} name="canal" className="select" defaultValue="salon">
              {channels.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
          </div>
        </div>
        {duree === "date" ? (
          <div className="field">
            <label className="label" htmlFor={`${id}-e`}>Date d’expiration</label>
            <input id={`${id}-e`} name="expiresOn" className="input" type="date" required min={new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)} />
          </div>
        ) : null}
        <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="label" style={{ marginBottom: 6 }}>À l’activation</legend>
          <div className="col g6">
            <label className="check"><input type="radio" name="activation" value="auto" checked={activation === "auto"} onChange={() => setActivation("auto")} />Créer automatiquement l’espace à l’activation</label>
            <label className="check"><input type="radio" name="activation" value="rattacher" checked={activation === "rattacher"} onChange={() => setActivation("rattacher")} />Rattacher à un espace existant</label>
            <label className="check"><input type="radio" name="activation" value="manuel" checked={activation === "manuel"} onChange={() => setActivation("manuel")} />Activation manuelle par l’équipe</label>
          </div>
        </fieldset>
        {activation === "rattacher" ? (
          <div className="field">
            <label className="label" htmlFor={`${id}-o`}>Espace</label>
            <select id={`${id}-o`} name="organizationId" className="select" required defaultValue="">
              <option value="" disabled>Choisir un espace…</option>
              {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
            <span className="hint">Les clés rattachées sont aussitôt actives pour cet espace.</span>
          </div>
        ) : null}
        <SubmitButton size="md" icon={KeyRound} className="btn-block" disabled={n < 1}>
          {n <= 1 ? "Générer 1 clé" : `Générer ${n} clés`}
        </SubmitButton>
      </ActionForm>

      {last ? (
        <div className="card-sunk col g8" role="status" aria-live="polite">
          <div className="row between g8">
            <span className="small strong">{last.keys.length} clé{last.keys.length > 1 ? "s" : ""} générée{last.keys.length > 1 ? "s" : ""}{last.lot ? ` · ${last.lot}` : ""}</span>
            <div className="row g4">
              <CopyButton text={last.keys.join("\n")} label="Copier toutes les clés">Copier</CopyButton>
              {last.lot ? <a className="btn btn-sm" href={`/api/licences/export?lot=${encodeURIComponent(last.lot)}`}><Download className="i i-sm" />CSV</a> : null}
            </div>
          </div>
          <div className="col g4" style={{ maxHeight: 180, overflowY: "auto" }}>
            {last.keys.map((k) => <span key={k} className="mono small">{k}</span>)}
          </div>
        </div>
      ) : null}
    </div>
  );
}
