"use client";
import { PLANS, slugify } from "@trame/core";
import { Badge, Button, cn } from "@trame/ui";
import { Check, Plus, X, Zap } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState, useTransition } from "react";
import { useToast } from "@/components/toast";
import { creerEspace, rechercherSiret, verifierSlug, type NewSpaceInput } from "../actions";

const STEPS = [
  { label: "Organisme", sub: "SIRET, type, sites" },
  { label: "Offre & licence", sub: "Plan, options, essai" },
  { label: "Hébergement", sub: "Mutualisé ou dédié" },
  { label: "Administrateur", sub: "Invitation, connexion" },
  { label: "Récapitulatif", sub: "Vérifier et créer" },
];
const OPTIONS = [
  { key: "boost_plus", label: "Boost+ — quota IA étendu (+99 €)" },
  { key: "sms", label: "Packs SMS convocations & relances" },
  { key: "marque_blanche", label: "Marque blanche du catalogue public" },
  { key: "api", label: "API & webhooks" },
];
const METHODS = [
  { key: "otp", label: "Code à usage unique par e-mail" },
  { key: "google", label: "Google" },
  { key: "microsoft", label: "Microsoft" },
  { key: "password", label: "E-mail et mot de passe" },
] as const;
const TYPES = [
  { key: "cfa", label: "CFA", hint: "Apprentissage, contrats OPCO, UAI" },
  { key: "of", label: "Organisme de formation", hint: "Formation continue, CPF, conventions" },
  { key: "cfa_of", label: "CFA + OF", hint: "Les deux activités dans un même espace" },
] as const;
type PlanKey = "essentiel" | "pro" | "reseau";
const eur = (c: number) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(c / 100) + " €";

export function Wizard({ communes, neonSimulationForced, inviterName }: { communes: string[]; neonSimulationForced: boolean; inviterName: string }) {
  const router = useRouter();
  const toast = useToast();
  const reduce = useReducedMotion();
  const uid = useId();
  const [step, setStep] = useState(1);
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Étape 1
  const [siret, setSiret] = useState("");
  const [lookup, setLookup] = useState<{ ok: boolean; text: string } | null>(null);
  const [name, setName] = useState("");
  const [nda, setNda] = useState("");
  const [uai, setUai] = useState("");
  const [city, setCity] = useState("Saint-Denis");
  const [qualiopi, setQualiopi] = useState("");
  const [type, setType] = useState<"cfa" | "of" | "cfa_of">("of");
  const [sites, setSites] = useState<string[]>([]);
  const [siteDraft, setSiteDraft] = useState("");
  // Étape 2
  const [plan, setPlan] = useState<PlanKey>("pro");
  const [options, setOptions] = useState<string[]>([]);
  const [seats, setSeats] = useState(String(PLANS.pro.seats));
  const [desktop, setDesktop] = useState(String(PLANS.pro.desktop));
  const [cycle, setCycle] = useState<"mensuel" | "annuel">("mensuel");
  const [mrr, setMrr] = useState("");
  const [trial, setTrial] = useState(true);
  const [trialDays, setTrialDays] = useState("14");
  // Étape 3
  const [hosting, setHosting] = useState<"mutualise" | "dedie">("mutualise");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [slugState, setSlugState] = useState<{ ok: boolean; message: string } | null>(null);
  const [customDomain, setCustomDomain] = useState("");
  const [simulateNeon, setSimulateNeon] = useState(true);
  // Étape 4
  const [adminName, setAdminName] = useState("");
  const [adminEmail, setAdminEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [methods, setMethods] = useState<string[]>(["otp", "google", "microsoft"]);
  const [require2fa, setRequire2fa] = useState(false);
  // Étape 5
  const [sendInvite, setSendInvite] = useState(true);
  const [scheduleInvoice, setScheduleInvoice] = useState(true);

  // Adresse proposée à partir du nom tant qu'elle n'a pas été modifiée à la main.
  useEffect(() => { if (!slugTouched) setSlug(slugify(name).slice(0, 40).replace(/-+$/g, "")); }, [name, slugTouched]);
  useEffect(() => {
    if (!slug) { setSlugState(null); return; }
    const h = setTimeout(async () => setSlugState(await verifierSlug(slug)), 350);
    return () => clearTimeout(h);
  }, [slug]);
  // Sièges et activations suivent l'offre choisie.
  useEffect(() => {
    const p = PLANS[plan];
    setSeats(String(p.seats || 200));
    setDesktop(String(p.desktop));
    if (plan === "reseau") setHosting("dedie");
  }, [plan]);

  const toggle = (list: string[], set: (v: string[]) => void, k: string) => set(list.includes(k) ? list.filter((x) => x !== k) : [...list, k]);
  const boostPlus = options.includes("boost_plus");
  const monthly = plan === "reseau" ? Math.round(Number(mrr.replace(",", ".")) * 100) || 0 : PLANS[plan].priceCents + (boostPlus ? 9900 : 0);

  function validate(s: number): Record<string, string> {
    const e: Record<string, string> = {};
    if (s === 1) {
      if (name.trim().length < 2) e.name = "Indiquez la raison sociale.";
      if (siret && siret.replace(/\D/g, "").length !== 14) e.siret = "Le SIRET compte 14 chiffres.";
    }
    if (s === 2) {
      if (plan === "reseau" && !(monthly > 0)) e.mrr = "Indiquez le montant mensuel négocié.";
      if (!(Number(seats) >= 1)) e.seats = "Au moins un siège.";
      if (!(Number(desktop) >= 0)) e.desktop = "Nombre invalide.";
      if (trial && !(Number(trialDays) >= 1 && Number(trialDays) <= 90)) e.trialDays = "Entre 1 et 90 jours.";
    }
    if (s === 3) {
      if (!slugState?.ok) e.slug = slugState?.message ?? "Choisissez une adresse.";
      if (customDomain && !/^([a-z0-9-]+\.)+[a-z]{2,}$/i.test(customDomain)) e.customDomain = "Domaine invalide.";
    }
    if (s === 4) {
      if (adminName.trim().length < 2) e.adminName = "Indiquez le prénom et le nom.";
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail.trim())) e.adminEmail = "Adresse e-mail invalide.";
      if (!methods.length) e.methods = "Autorisez au moins une méthode.";
    }
    return e;
  }
  const go = (n: number) => {
    if (n > step) {
      for (let s = step; s < n; s++) {
        const e = validate(s);
        if (Object.keys(e).length) { setErrors(e); setStep(s); toast.error(Object.values(e)[0]!); return; }
      }
    }
    setErrors({});
    setStep(n);
  };

  const prefill = () => start(async () => {
    const r = await rechercherSiret(siret);
    if (!r.ok) { setLookup({ ok: false, text: r.error }); return; }
    if (r.name) setName(r.name);
    if (r.city && communes.includes(r.city)) setCity(r.city);
    if (r.nda) setNda(r.nda);
    setLookup({ ok: true, text: `Raison sociale${r.city ? ", commune" : ""}${r.nda ? " et numéro de déclaration d’activité" : ""} retrouvés dans l’annuaire public des entreprises. Vérifiez avant de continuer.` });
  });

  const submit = () => start(async () => {
    for (let s = 1; s <= 4; s++) {
      const e = validate(s);
      if (Object.keys(e).length) { setErrors(e); setStep(s); toast.error(Object.values(e)[0]!); return; }
    }
    const input: NewSpaceInput = {
      name: name.trim(), slug, type, plan, hosting, city, siret: siret.trim() || undefined, nda: nda.trim() || undefined, uai: uai.trim() || undefined,
      adminName: adminName.trim(), adminEmail: adminEmail.trim(), trialDays: trial ? Number(trialDays) : 0, sendInvite,
      options, sites, qualiopiExpiresAt: qualiopi, seats: Number(seats), desktop: Number(desktop), cycle, mrr, trial, customDomain: customDomain.trim(),
      simulateNeon: neonSimulationForced || simulateNeon, methods: methods as NewSpaceInput["methods"], require2fa, scheduleInvoice, phone: phone.trim() || undefined,
    };
    const r = await creerEspace(input);
    toast.result(r);
    if (!r.ok) {
      if (r.fields) {
        setErrors(r.fields);
        const f = Object.keys(r.fields)[0] ?? "";
        setStep(["name", "siret"].includes(f) ? 1 : f === "slug" ? 3 : ["adminName", "adminEmail"].includes(f) ? 4 : 5);
      }
      return;
    }
    router.push(`/espaces/${r.data!.id}`);
  });

  const field = (k: string) => (errors[k] ? { "aria-invalid": true as const, "aria-describedby": `${uid}-${k}` } : {});
  const err = (k: string) => (errors[k] ? <span id={`${uid}-${k}`} className="xs c-rouge" role="alert">{errors[k]}</span> : null);
  const sel = (on: boolean, color = "var(--ink)") => ({ gap: 6, cursor: "pointer", borderColor: on ? color : undefined, boxShadow: on ? `0 0 0 1px ${color}` : undefined });

  return (
    <div className="row g20 wrap" style={{ alignItems: "flex-start" }}>
      <nav className="card" style={{ flex: "1 1 220px", maxWidth: 280, gap: 4, padding: 12 }} aria-label="Étapes">
        {STEPS.map((s, i) => {
          const n = i + 1, on = n === step, done = n < step;
          return (
            <button key={s.label} type="button" className="nav-item" aria-current={on ? "step" : undefined} aria-label={`Étape ${n} : ${s.label}${done ? " (terminée)" : ""}`} onClick={() => go(n)}
              style={{ border: 0, background: on ? "var(--bg-3)" : "transparent", color: on ? "var(--text)" : "var(--text-3)", width: "100%", textAlign: "left", cursor: "pointer" }}>
              <span className="avatar" style={{ width: 24, height: 24, fontSize: 11, background: on ? "var(--mauve)" : done ? "var(--ink)" : "var(--bg-4)", color: on ? "#fff" : done ? "var(--on-ink)" : "var(--text-3)" }}>{done ? <Check className="i i-sm" aria-label="terminée" /> : n}</span>
              <span className="col"><span className="small strong">{s.label}</span><span className="xs faint">{s.sub}</span></span>
            </button>
          );
        })}
      </nav>

      <div className="col g16" style={{ flex: "999 1 520px", minWidth: 0 }}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={step} initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={reduce ? undefined : { opacity: 0, y: -6 }} transition={{ duration: 0.18 }}
            className="card" style={{ padding: 24, gap: 18 }}>
            {step === 1 ? (
              <>
                <div className="col g4"><h2 className="h2">Organisme</h2><p className="small muted">Identité légale de l’espace. Le SIRET suffit pour pré-remplir le reste.</p></div>
                <div className="row g8" style={{ alignItems: "flex-end" }}>
                  <div className="field grow"><label className="label" htmlFor={`${uid}-siret`}>SIRET</label><input id={`${uid}-siret`} className="input mono" value={siret} onChange={(e) => setSiret(e.target.value)} placeholder="901 482 337 00015" inputMode="numeric" {...field("siret")} />{err("siret")}</div>
                  <Button variant="mauve" icon={Zap} onClick={prefill} loading={pending} disabled={siret.replace(/\D/g, "").length !== 14}>Pré-remplir</Button>
                </div>
                {lookup ? <div className={cn("alert", lookup.ok ? "alert-mauve" : "alert-roi")} role="status"><Zap className="i" /><p className="small">{lookup.text}</p></div> : null}
                <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(240px, 100%), 1fr))" }}>
                  <div className="field"><label className="label" htmlFor={`${uid}-name`}>Raison sociale</label><input id={`${uid}-name`} className="input" value={name} onChange={(e) => setName(e.target.value)} {...field("name")} />{err("name")}</div>
                  <div className="field"><label className="label" htmlFor={`${uid}-nda`}>N° de déclaration d’activité</label><input id={`${uid}-nda`} className="input mono" value={nda} onChange={(e) => setNda(e.target.value)} placeholder="04 97 XXXXX 97" /></div>
                  <div className="field"><label className="label" htmlFor={`${uid}-city`}>Commune du siège</label><select id={`${uid}-city`} className="select" value={city} onChange={(e) => setCity(e.target.value)}>{communes.map((c) => <option key={c}>{c}</option>)}</select></div>
                  <div className="field"><label className="label" htmlFor={`${uid}-q`}>Échéance Qualiopi</label><input id={`${uid}-q`} type="date" className="input" value={qualiopi} onChange={(e) => setQualiopi(e.target.value)} /></div>
                  {type !== "of" ? <div className="field"><label className="label" htmlFor={`${uid}-uai`}>UAI</label><input id={`${uid}-uai`} className="input mono" value={uai} onChange={(e) => setUai(e.target.value)} placeholder="9740000X" /></div> : null}
                </div>
                <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}><legend className="label">Type d’organisme</legend>
                  <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(180px, 100%), 1fr))", gap: 10 }}>
                    {TYPES.map((x) => (
                      <label key={x.key} className="card card-tight" style={sel(type === x.key)}>
                        <span className="row g8"><input type="radio" name="type" checked={type === x.key} onChange={() => setType(x.key)} /><span className="strong small">{x.label}</span></span>
                        <span className="xs muted">{x.hint}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
                <div className="field"><span className="label">Sites de formation</span>
                  <div className="row g8 wrap">
                    <span className="chip on" style={{ color: "var(--on-ink)" }}>{city} (siège)</span>
                    {sites.map((s) => <button key={s} type="button" className="chip on" style={{ color: "var(--on-ink)" }} onClick={() => setSites(sites.filter((x) => x !== s))} aria-label={`Retirer le site ${s}`}>{s}<X className="i i-sm" /></button>)}
                    <select className="select" value={siteDraft} onChange={(e) => setSiteDraft(e.target.value)} aria-label="Commune du site à ajouter" style={{ width: 180, height: 30 }}>
                      <option value="">Commune…</option>{communes.filter((c) => c !== city && !sites.includes(c)).map((c) => <option key={c}>{c}</option>)}
                    </select>
                    <button type="button" className="chip" disabled={!siteDraft} onClick={() => { setSites([...sites, siteDraft]); setSiteDraft(""); }}><Plus className="i i-sm" />Ajouter un site</button>
                  </div>
                </div>
              </>
            ) : null}

            {step === 2 ? (
              <>
                <div className="col g4"><h2 className="h2">Offre & licence</h2><p className="small muted">La licence porte le plan, les sièges, les modules et les activations desktop.</p></div>
                <div className="grid" role="radiogroup" aria-label="Offre" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(220px, 100%), 1fr))", gap: 12 }}>
                  {(["essentiel", "pro", "reseau"] as const).map((k) => (
                    <label key={k} className="card" style={sel(plan === k, "var(--mauve)")}>
                      <span className="row between"><span className="strong">{PLANS[k].label}</span><input type="radio" name="plan" checked={plan === k} onChange={() => setPlan(k)} /></span>
                      <span className="display" style={{ fontSize: 26, fontWeight: 600 }}>{k === "reseau" ? "Sur devis" : <>{eur(PLANS[k].priceCents)} <span className="small muted">/ mois HT</span></>}</span>
                      <span className="xs muted">{k === "essentiel" ? "150 apprenants · 10 sièges · Boost standard" : k === "pro" ? "600 apprenants · 40 sièges · desktop · Boost étendu" : "Multi-sites, illimité, hébergement dédié possible"}</span>
                    </label>
                  ))}
                </div>
                <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}><legend className="label">Options</legend>
                  <div className="col g8">{OPTIONS.map((o) => <label key={o.key} className="check"><input type="checkbox" checked={options.includes(o.key)} onChange={() => toggle(options, setOptions, o.key)} />{o.label}</label>)}</div>
                </fieldset>
                <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(200px, 100%), 1fr))" }}>
                  <div className="field"><label className="label" htmlFor={`${uid}-seats`}>Sièges</label><input id={`${uid}-seats`} type="number" min={1} className="input num" value={seats} onChange={(e) => setSeats(e.target.value)} {...field("seats")} />{err("seats")}</div>
                  <div className="field"><label className="label" htmlFor={`${uid}-act`}>Activations desktop</label><input id={`${uid}-act`} type="number" min={0} className="input num" value={desktop} onChange={(e) => setDesktop(e.target.value)} {...field("desktop")} />{err("desktop")}</div>
                  <div className="field"><label className="label" htmlFor={`${uid}-cycle`}>Facturation</label><select id={`${uid}-cycle`} className="select" value={cycle} onChange={(e) => setCycle(e.target.value as "mensuel" | "annuel")}><option value="mensuel">Mensuelle</option><option value="annuel">Annuelle (2 mois offerts)</option></select></div>
                  {plan === "reseau" ? <div className="field"><label className="label" htmlFor={`${uid}-mrr`}>Montant mensuel négocié (€ HT)</label><input id={`${uid}-mrr`} className="input num" inputMode="decimal" value={mrr} onChange={(e) => setMrr(e.target.value)} placeholder="1290" {...field("mrr")} />{err("mrr")}</div> : null}
                </div>
                <div className="row between card-sunk g12 wrap">
                  <div className="col"><span className="small strong">Période d’essai</span><span className="xs muted">{trial ? `${trialDays} jours, sans moyen de paiement` : "Facturation dès la création"}</span></div>
                  <div className="row g10">
                    {trial ? <select className="select" value={trialDays} onChange={(e) => setTrialDays(e.target.value)} aria-label="Durée de l’essai" style={{ width: 110, height: 30 }}><option value="7">7 jours</option><option value="14">14 jours</option><option value="30">30 jours</option><option value="60">60 jours</option></select> : null}
                    <button type="button" role="switch" aria-checked={trial} aria-label="Période d’essai" className={cn("switch", trial && "on")} onClick={() => setTrial(!trial)} style={{ cursor: "pointer" }} />
                  </div>
                </div>
              </>
            ) : null}

            {step === 3 ? (
              <>
                <div className="col g4"><h2 className="h2">Hébergement & isolation</h2><p className="small muted">Dans tous les cas, l’espace ne voit que ses propres données.</p></div>
                <div className="grid" role="radiogroup" aria-label="Hébergement" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(260px, 100%), 1fr))", gap: 12 }}>
                  <label className="card" style={sel(hosting === "mutualise")}>
                    <span className="row g8"><input type="radio" name="hosting" checked={hosting === "mutualise"} onChange={() => setHosting("mutualise")} /><span className="strong">Mutualisé</span><Badge>Recommandé</Badge></span>
                    <span className="small muted">Base partagée, isolation par identifiant d’espace. Mise en service immédiate.</span>
                  </label>
                  <label className="card" style={sel(hosting === "dedie")}>
                    <span className="row g8"><input type="radio" name="hosting" checked={hosting === "dedie"} onChange={() => setHosting("dedie")} /><span className="strong">Dédié</span><Badge tone="roi">Réseau</Badge></span>
                    <span className="small muted">Projet Neon séparé (aws-eu-central-1), sauvegardes et montée en charge propres. Création en 2 minutes environ.</span>
                  </label>
                </div>
                {hosting === "dedie" ? (
                  <label className="check card-sunk" style={{ padding: "10px 12px" }}>
                    <input type="checkbox" checked={neonSimulationForced || simulateNeon} disabled={neonSimulationForced} onChange={(e) => setSimulateNeon(e.target.checked)} />
                    <span className="col"><span className="small strong">Mode simulation Neon</span><span className="xs muted">{neonSimulationForced ? "Imposé hors production ou sans clé NEON_API_KEY : la requête est journalisée, jamais envoyée." : "Décochez pour créer réellement le projet (ressource facturée)."}</span></span>
                  </label>
                ) : null}
                <div className="field"><label className="label" htmlFor={`${uid}-slug`}>Adresse de l’espace</label>
                  <div className="row g8" style={{ alignItems: "center" }}>
                    <input id={`${uid}-slug`} className="input mono" value={slug} onChange={(e) => { setSlugTouched(true); setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "")); }} {...field("slug")} />
                    <span className="mono muted">.trame.re</span>
                  </div>
                  {slugState ? <span className={cn("xs", slugState.ok ? "c-emeraude" : "c-rouge")} role="status">{slugState.message}{slugState.ok ? ` Le catalogue public sera servi sur ${slug}.trame.re/formations.` : ""}</span> : null}
                  {err("slug")}
                </div>
                <div className="field"><label className="label" htmlFor={`${uid}-dom`}>Domaine personnalisé (facultatif)</label><input id={`${uid}-dom`} className="input mono" value={customDomain} onChange={(e) => setCustomDomain(e.target.value)} placeholder="formations.exemple.re" {...field("customDomain")} />{err("customDomain")}</div>
                <p className="xs muted">Données de départ : l’espace est créé vide. Les imports (CSV, Excel) se font ensuite depuis l’espace par son administrateur.</p>
              </>
            ) : null}

            {step === 4 ? (
              <>
                <div className="col g4"><h2 className="h2">Administrateur & accès</h2><p className="small muted">La première personne invitée reçoit tous les droits sur l’espace.</p></div>
                <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(240px, 100%), 1fr))" }}>
                  <div className="field"><label className="label" htmlFor={`${uid}-an`}>Prénom et nom</label><input id={`${uid}-an`} className="input" value={adminName} onChange={(e) => setAdminName(e.target.value)} autoComplete="off" {...field("adminName")} />{err("adminName")}</div>
                  <div className="field"><label className="label" htmlFor={`${uid}-ae`}>E-mail</label><input id={`${uid}-ae`} type="email" className="input" value={adminEmail} onChange={(e) => setAdminEmail(e.target.value)} autoComplete="off" {...field("adminEmail")} />{err("adminEmail")}</div>
                  <div className="field"><label className="label" htmlFor={`${uid}-ap`}>Téléphone (facultatif)</label><input id={`${uid}-ap`} className="input" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0692 00 00 00" /></div>
                </div>
                <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}><legend className="label">Méthodes de connexion autorisées</legend>
                  <div className="col g8">
                    {METHODS.map((m) => <label key={m.key} className="check"><input type="checkbox" checked={methods.includes(m.key)} onChange={() => toggle(methods, setMethods, m.key)} />{m.label}</label>)}
                    <label className="check"><input type="checkbox" checked={require2fa} onChange={(e) => setRequire2fa(e.target.checked)} />Double facteur obligatoire pour l’équipe</label>
                    {err("methods")}
                  </div>
                </fieldset>
              </>
            ) : null}

            {step === 5 ? (
              <>
                <div className="col g4"><h2 className="h2">Récapitulatif</h2><p className="small muted">Tout peut être modifié ensuite depuis la fiche de l’espace.</p></div>
                <div className="list">
                  <Recap k="Organisme" v={`${name || "—"} · ${TYPES.find((x) => x.key === type)!.label} · ${city}${sites.length ? ` + ${sites.length} site${sites.length > 1 ? "s" : ""}` : ""}`} />
                  <Recap k="Offre" v={`${PLANS[plan].label}${options.length ? ` + ${options.map((o) => OPTIONS.find((x) => x.key === o)!.label.split(" —")[0]!.split(" (")[0]).join(" + ")}` : ""} · ${cycle}${trial ? ` · essai ${trialDays} j` : ""}`} />
                  <Recap k="Montant" v={plan === "reseau" ? `${eur(monthly)} / mois HT (négocié)` : `${eur(monthly)} / mois HT${cycle === "annuel" ? ` · ${eur(monthly * 10)} / an` : ""}`} />
                  <Recap k="Hébergement" v={`${hosting === "dedie" ? `Dédié · projet Neon${neonSimulationForced || simulateNeon ? " (simulation)" : ""}` : "Mutualisé"} · ${slug || "—"}.trame.re`} />
                  <Recap k="Administrateur" v={`${adminName || "—"} · ${adminEmail || "—"}`} />
                  <Recap k="Clé de licence" v={`Générée à la création · ${seats} sièges · ${desktop} activations`} />
                </div>
                <div className="col g8">
                  <label className="check"><input type="checkbox" checked={sendInvite} onChange={(e) => setSendInvite(e.target.checked)} />Envoyer l’e-mail de bienvenue et l’invitation (de la part de {inviterName})</label>
                  <label className="check" style={{ opacity: trial && plan !== "reseau" ? 1 : 0.55 }}><input type="checkbox" checked={scheduleInvoice && trial} disabled={!trial} onChange={(e) => setScheduleInvoice(e.target.checked)} />Programmer la facture à la fin de l’essai</label>
                </div>
              </>
            ) : null}

            <div className="row between" style={{ borderTop: "1px solid var(--line)", paddingTop: 16 }}>
              <Button onClick={() => go(step - 1)} disabled={step === 1 || pending}>Précédent</Button>
              <span className="small muted">Étape {step} sur 5</span>
              {step < 5 ? <Button variant="primary" onClick={() => go(step + 1)} disabled={pending && step !== 1}>Continuer</Button>
                : <Button variant="primary" onClick={submit} loading={pending}>Créer l’espace</Button>}
            </div>
          </motion.div>
        </AnimatePresence>
      </div>

      <aside className="card" style={{ flex: "1 1 220px", maxWidth: 300, gap: 12 }} aria-label="Ce qui sera créé">
        <h2 className="h3">Ce qui sera créé</h2>
        <div className="list">
          {["Espace isolé + catalogue public", "Compte et adhésion du propriétaire", "Clé de licence et droits", sendInvite ? "Invitation via Resend" : "Sans e-mail d’invitation", hosting === "dedie" ? "Projet Neon dédié" : "Hébergement mutualisé"].map((x) => (
            <div key={x} className="list-item"><Check className="i i-sm c-emeraude" aria-hidden="true" /><span className="small">{x}</span></div>
          ))}
        </div>
        <p className="xs muted">Chaque création est inscrite au journal d’audit avec votre identité et l’heure.</p>
      </aside>
    </div>
  );
}

function Recap({ k, v }: { k: string; v: string }) {
  return <div className="list-item"><span className="small muted" style={{ width: 130, flex: "none" }}>{k}</span><span className="small strong grow">{v}</span></div>;
}
