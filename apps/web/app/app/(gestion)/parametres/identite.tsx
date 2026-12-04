"use client";
import { initiales } from "@trame/core";
import { Field, Spinner } from "@trame/ui";
import { ExternalLink, ImagePlus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type CSSProperties } from "react";
import {
  BRAND_ACCEPT, BRAND_ACCEPT_MIME, BRAND_LABEL, BRAND_MAX_BYTES, DEFAULT_CATALOG_TITLE, HEX_COLOR, SOCIALS, readableOn,
  type BrandKind, type SocialKey,
} from "@/lib/brand/shared";
import { ActionForm, SubmitButton } from "../../_components/action-form";
import { useToast } from "../../_components/toaster";
import { removeBrandAsset, updateIdentity, uploadBrandAsset } from "./actions";

export type IdentityInitial = {
  name: string; legalName: string; siret: string; nda: string; uai: string; phone: string; email: string; website: string;
  address: string; city: string; tagline: string; brandColor: string; catalogTitle: string; catalogIntro: string; legalNotice: string;
  socials: Partial<Record<SocialKey, string>>;
};

const COLORS = [
  { v: "#6D28D9", l: "Mauve" }, { v: "#1D4ED8", l: "Bleu roi" }, { v: "#059669", l: "Émeraude" }, { v: "#DC2626", l: "Rouge" },
  { v: "#EA580C", l: "Orange" }, { v: "#0E7490", l: "Lagon" }, { v: "#0A0A0B", l: "Noir" },
];

const grid = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(240px, 100%), 1fr))", gap: 12 } as const;
const bare = { border: 0, padding: 0, margin: 0, minWidth: 0 } as const;
const checker: CSSProperties = {
  backgroundColor: "#fff",
  backgroundImage: "linear-gradient(45deg,#f1f1f3 25%,transparent 25%),linear-gradient(-45deg,#f1f1f3 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#f1f1f3 75%),linear-gradient(-45deg,transparent 75%,#f1f1f3 75%)",
  backgroundSize: "14px 14px",
  backgroundPosition: "0 0,0 7px,7px -7px,-7px 0",
};

/** Section « Identité et personnalisation » des paramètres : images, coordonnées, catalogue public, aperçu en direct. */
export function IdentityEditor({ initial, assets, slug, kindLabel, showUai, canAdmin }: {
  initial: IdentityInitial;
  assets: Record<BrandKind, string | null>;
  slug: string;
  kindLabel: string;
  showUai: boolean;
  canAdmin: boolean;
}) {
  const [name, setName] = useState(initial.name);
  const [tagline, setTagline] = useState(initial.tagline);
  const [title, setTitle] = useState(initial.catalogTitle);
  const [intro, setIntro] = useState(initial.catalogIntro);
  const [color, setColor] = useState(initial.brandColor.toUpperCase());
  const [hexDraft, setHexDraft] = useState(initial.brandColor.toUpperCase());
  const [local, setLocal] = useState<Partial<Record<BrandKind, string | null>>>({});
  const shown = (k: BrandKind) => (k in local ? local[k] ?? null : assets[k]);

  const pickColor = (v: string) => { const c = v.toUpperCase(); setColor(c); setHexDraft(c); };

  return (
    <div className="col g16">
      <section className="card" aria-labelledby="apercu-titre">
        <div className="card-h">
          <div className="col g2">
            <h2 id="apercu-titre" className="h3">Aperçu en direct</h2>
            <span className="xs faint">En-tête de votre catalogue public avec les réglages en cours (avant enregistrement).</span>
          </div>
          <a className="btn btn-sm" href={`/c/${slug}`} target="_blank" rel="noopener noreferrer">
            Voir mon catalogue public<ExternalLink className="i i-sm" aria-hidden="true" />
          </a>
        </div>
        <CataloguePreview name={name} kindLabel={kindLabel} logo={shown("logo")} banner={shown("banner")} color={HEX_COLOR.test(color) ? color : null} title={title} tagline={tagline} intro={intro} />
      </section>

      <section className="card" aria-labelledby="images-titre">
        <div className="card-h">
          <div className="col g2">
            <h2 id="images-titre" className="h3">Images de marque</h2>
            <span className="xs faint">PNG, JPG, SVG ou WebP, 2 Mo au maximum. Les images sont redimensionnées et optimisées automatiquement ; un SVG est converti en PNG.</span>
          </div>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(250px, 100%), 1fr))", gap: 12 }}>
          {(["logo", "icon", "banner"] as const).map((k) => (
            <AssetUploader key={k} kind={k} url={assets[k]} canAdmin={canAdmin} onLocal={(u) => setLocal((s) => ({ ...s, [k]: u }))} onSettled={() => setLocal((s) => { const n = { ...s }; delete n[k]; return n; })} />
          ))}
        </div>
      </section>

      <ActionForm action={updateIdentity} closeOnSuccess={false} className="col g16">
        <fieldset disabled={!canAdmin} className="col g16" style={bare}>
          <section className="card" aria-labelledby="catalogue-titre">
            <div className="card-h">
              <div className="col g2">
                <h2 id="catalogue-titre" className="h3">Nom, couleur et catalogue public</h2>
                <span className="xs faint">Le nom affiché apparaît dans les portails, les documents et les e-mails envoyés au nom du centre.</span>
              </div>
            </div>
            <div style={grid}>
              <Field label="Nom affiché" htmlFor="id-name"><input id="id-name" name="name" className="input" defaultValue={initial.name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={80} /></Field>
              <Field label="Adresse du catalogue public" htmlFor="id-slug" hint="Identifiant de l'espace, non modifiable."><input id="id-slug" className="input mono" value={`/c/${slug}`} readOnly /></Field>
            </div>
            <Field label="Accroche" htmlFor="id-tagline" hint="Une phrase courte affichée sous le titre du catalogue (140 caractères).">
              <input id="id-tagline" name="tagline" className="input" defaultValue={initial.tagline} maxLength={140} onChange={(e) => setTagline(e.target.value)} />
            </Field>
            <Field label="Titre du catalogue" htmlFor="id-ctitle" hint={`Laissé vide : « ${DEFAULT_CATALOG_TITLE} »`}>
              <input id="id-ctitle" name="catalogTitle" className="input" defaultValue={initial.catalogTitle} maxLength={90} placeholder={DEFAULT_CATALOG_TITLE} onChange={(e) => setTitle(e.target.value)} />
            </Field>
            <Field label="Texte de présentation du catalogue" htmlFor="id-intro" hint="Quelques lignes sur le centre : histoire, valeurs, points forts (1 500 caractères).">
              <textarea id="id-intro" name="catalogIntro" className="textarea" rows={4} defaultValue={initial.catalogIntro} maxLength={1500} onChange={(e) => setIntro(e.target.value)} />
            </Field>
            <fieldset className="col g8" style={bare}>
              <legend className="label" style={{ marginBottom: 6 }}>Couleur de marque</legend>
              <input type="hidden" name="brandColor" value={HEX_COLOR.test(color) ? color : ""} />
              <div className="row g8 wrap" role="group" aria-label="Couleurs proposées">
                <button type="button" className={`chip${color === "" ? " on" : ""}`} aria-pressed={color === ""} onClick={() => pickColor("")}>Par défaut</button>
                {COLORS.map((c) => (
                  <button key={c.v} type="button" className={`chip${color === c.v ? " on" : ""}`} aria-pressed={color === c.v} onClick={() => pickColor(c.v)}>
                    <span aria-hidden="true" style={{ width: 14, height: 14, borderRadius: 4, background: c.v, display: "inline-block", boxShadow: "inset 0 0 0 1px rgba(0,0,0,.12)" }} />{c.l}
                  </button>
                ))}
              </div>
              <div className="row g8 wrap" style={{ alignItems: "center" }}>
                <label htmlFor="id-color-picker" className="small muted">Couleur libre</label>
                <input id="id-color-picker" type="color" value={HEX_COLOR.test(color) ? color.toLowerCase() : "#0a0a0b"} onChange={(e) => pickColor(e.target.value)} style={{ width: 44, height: 34, padding: 2, border: "1px solid var(--line)", borderRadius: 8, background: "var(--bg)", cursor: "pointer" }} />
                <label htmlFor="id-color-hex" className="sr-only">Code hexadécimal de la couleur</label>
                <input
                  id="id-color-hex" className="input mono" style={{ width: 120 }} value={hexDraft} placeholder="#RRGGBB" maxLength={7}
                  aria-invalid={hexDraft !== "" && !HEX_COLOR.test(hexDraft)}
                  onChange={(e) => {
                    let v = e.target.value.trim().toUpperCase();
                    if (v && !v.startsWith("#")) v = `#${v}`;
                    setHexDraft(v);
                    if (v === "" || HEX_COLOR.test(v)) setColor(v);
                  }}
                />
                {hexDraft !== "" && !HEX_COLOR.test(hexDraft) ? <span className="xs c-rouge">Format attendu : #RRGGBB</span> : null}
              </div>
              <span className="xs faint">Appliquée aux boutons et aux filtres du catalogue public, aux portails et aux e-mails. Le texte passe automatiquement en blanc ou en noir pour rester lisible.</span>
            </fieldset>
          </section>

          <section className="card" aria-labelledby="legal-titre">
            <div className="card-h">
              <div className="col g2">
                <h2 id="legal-titre" className="h3">Informations légales et coordonnées</h2>
                <span className="xs faint">Reprises en en-tête des documents PDF et en pied de page du catalogue public.</span>
              </div>
            </div>
            <div style={grid}>
              <Field label="Raison sociale" htmlFor="id-legal" hint="Si elle diffère du nom affiché."><input id="id-legal" name="legalName" className="input" defaultValue={initial.legalName} maxLength={120} /></Field>
              <Field label="SIRET" htmlFor="id-siret"><input id="id-siret" name="siret" className="input mono" defaultValue={initial.siret} inputMode="numeric" placeholder="14 chiffres" /></Field>
              <Field label="N° de déclaration d'activité (NDA)" htmlFor="id-nda"><input id="id-nda" name="nda" className="input mono" defaultValue={initial.nda} inputMode="numeric" placeholder="11 chiffres" /></Field>
              {showUai ? (
                <Field label="Code UAI" htmlFor="id-uai" hint="Pour les CFA (ex. 9741234A)."><input id="id-uai" name="uai" className="input mono" defaultValue={initial.uai} /></Field>
              ) : <input type="hidden" name="uai" value={initial.uai} />}
              <Field label="Adresse" htmlFor="id-address"><input id="id-address" name="address" className="input" defaultValue={initial.address} maxLength={200} /></Field>
              <Field label="Commune" htmlFor="id-city"><input id="id-city" name="city" className="input" defaultValue={initial.city} maxLength={80} /></Field>
              <Field label="Téléphone" htmlFor="id-phone"><input id="id-phone" name="phone" type="tel" className="input" defaultValue={initial.phone} placeholder="0262 00 00 00" /></Field>
              <Field label="E-mail de contact" htmlFor="id-email"><input id="id-email" name="email" type="email" className="input" defaultValue={initial.email} /></Field>
              <Field label="Site web" htmlFor="id-web"><input id="id-web" name="website" className="input" defaultValue={initial.website} placeholder="https://" /></Field>
            </div>
          </section>

          <section className="card" aria-labelledby="reseaux-titre">
            <div className="card-h">
              <div className="col g2">
                <h2 id="reseaux-titre" className="h3">Réseaux sociaux</h2>
                <span className="xs faint">Liens affichés en pied de page du catalogue public. Laissez vide ce que vous n'utilisez pas.</span>
              </div>
            </div>
            <div style={grid}>
              {SOCIALS.map((s) => (
                <Field key={s.key} label={s.label} htmlFor={`id-soc-${s.key}`}>
                  <input id={`id-soc-${s.key}`} name={`social_${s.key}`} className="input" defaultValue={initial.socials[s.key] ?? ""} placeholder={s.placeholder} inputMode="url" />
                </Field>
              ))}
            </div>
          </section>

          <section className="card" aria-labelledby="mentions-titre">
            <div className="card-h">
              <div className="col g2">
                <h2 id="mentions-titre" className="h3">Mentions légales et pied de page</h2>
                <span className="xs faint">Affichées sur la page « Mentions légales » de votre catalogue ; le début apparaît en pied de page.</span>
              </div>
            </div>
            <Field label="Mentions légales" htmlFor="id-mentions" hint="Éditeur, directeur de la publication, forme juridique, capital, RCS… (6 000 caractères).">
              <textarea id="id-mentions" name="legalNotice" className="textarea" rows={6} defaultValue={initial.legalNotice} maxLength={6000} />
            </Field>
          </section>
        </fieldset>
        {canAdmin ? (
          <div className="card row between wrap g8" style={{ position: "sticky", bottom: 12, zIndex: 5, padding: "10px 14px", boxShadow: "var(--sh-2)", flexDirection: "row", alignItems: "center" }}>
            <span className="small muted">Les images sont enregistrées dès leur envoi ; les autres réglages avec ce bouton.</span>
            <SubmitButton pendingLabel="Enregistrement…">Enregistrer l'identité</SubmitButton>
          </div>
        ) : null}
      </ActionForm>
    </div>
  );
}

/** Envoi, remplacement et suppression d'une image de marque. */
function AssetUploader({ kind, url, canAdmin, onLocal, onSettled }: {
  kind: BrandKind; url: string | null; canAdmin: boolean; onLocal: (u: string | null) => void; onSettled: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  const [preview, setPreview] = useState<string | null>(null);
  const toast = useToast();
  const router = useRouter();
  const label = BRAND_LABEL[kind];
  const current = preview ?? url;

  // L'aperçu local disparaît quand l'adresse définitive arrive du serveur.
  useEffect(() => {
    setPreview((p) => { if (p) URL.revokeObjectURL(p); return null; });
    onSettled();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);

  const send = (file: File) => {
    if (file.size > BRAND_MAX_BYTES) { toast({ tone: "erreur", title: "Image trop lourde", body: "2 Mo au maximum." }); return; }
    if (file.type && !BRAND_ACCEPT_MIME.includes(file.type)) { toast({ tone: "erreur", title: "Format non accepté", body: "Envoyez une image PNG, JPG, SVG ou WebP." }); return; }
    const obj = URL.createObjectURL(file);
    setPreview(obj);
    onLocal(obj);
    const fd = new FormData();
    fd.set("kind", kind);
    fd.set("fichier", file);
    start(async () => {
      const r = await uploadBrandAsset(fd);
      if (r.ok) {
        toast({ tone: "succes", title: r.message ?? "Image enregistrée." });
        router.refresh();
      } else {
        toast({ tone: "erreur", title: "Envoi impossible", body: r.error });
        URL.revokeObjectURL(obj);
        setPreview(null);
        onSettled();
      }
    });
  };

  const remove = () => {
    if (!window.confirm(`Retirer ${label.noun} ? Le catalogue, les portails et les documents reprendront l'affichage par défaut.`)) return;
    onLocal(null);
    start(async () => {
      const r = await removeBrandAsset(kind);
      if (r.ok) { toast({ tone: "succes", title: r.message ?? "Image retirée." }); router.refresh(); }
      else { toast({ tone: "erreur", title: "Action impossible", body: r.error }); onSettled(); }
    });
  };

  const isBanner = kind === "banner";
  return (
    <div className="card-sunk col g10" style={{ padding: 12, gridColumn: isBanner ? "1 / -1" : undefined }}>
      <div className="col g2">
        <span className="strong small">{label.title}</span>
        <span className="xs faint">{label.hint}</span>
      </div>
      <div
        className="row center"
        style={{ ...checker, height: isBanner ? 150 : 110, borderRadius: 10, border: "1px solid var(--line)", overflow: "hidden", position: "relative", justifyContent: "center", alignItems: "center" }}
      >
        {current ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={current} alt={`${label.title} actuel`} style={isBanner ? { width: "100%", height: "100%", objectFit: "cover" } : { maxWidth: "86%", maxHeight: kind === "icon" ? 80 : 84, objectFit: "contain" }} />
        ) : (
          <span className="xs faint">Aucune image</span>
        )}
        {pending ? <span className="row center" style={{ position: "absolute", inset: 0, background: "rgba(255,255,255,.65)", justifyContent: "center", alignItems: "center" }}><Spinner /></span> : null}
      </div>
      {canAdmin ? (
        <div className="row g8 wrap">
          <input
            ref={input} type="file" accept={BRAND_ACCEPT} className="sr-only" tabIndex={-1} aria-hidden="true"
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) send(f); }}
          />
          <button type="button" className="btn btn-sm" disabled={pending} onClick={() => input.current?.click()}>
            <ImagePlus className="i i-sm" aria-hidden="true" />{url ? "Remplacer" : "Envoyer une image"}
          </button>
          {url ? (
            <button type="button" className="btn btn-sm btn-ghost" disabled={pending} onClick={remove} aria-label={`Retirer ${label.noun}`}>
              <Trash2 className="i i-sm" aria-hidden="true" />Supprimer
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** Miniature de l'en-tête du catalogue public. */
function CataloguePreview({ name, kindLabel, logo, banner, color, title, tagline, intro }: {
  name: string; kindLabel: string; logo: string | null; banner: string | null; color: string | null; title: string; tagline: string; intro: string;
}) {
  const on = color ? readableOn(color) : "var(--on-ink)";
  const accent = color ?? "var(--ink)";
  return (
    <div style={{ border: "1px solid var(--line)", borderRadius: 12, overflow: "hidden", background: "var(--bg-2)" }} aria-label="Aperçu du catalogue public" role="img">
      <div className="row g6" style={{ padding: "6px 10px", background: "var(--bg-3)", borderBottom: "1px solid var(--line)", alignItems: "center" }} aria-hidden="true">
        <span style={{ width: 8, height: 8, borderRadius: 99, background: "var(--line)" }} />
        <span style={{ width: 8, height: 8, borderRadius: 99, background: "var(--line)" }} />
        <span style={{ width: 8, height: 8, borderRadius: 99, background: "var(--line)" }} />
      </div>
      <div className="row between wrap g10" style={{ background: "var(--bg)", padding: "10px 14px", borderBottom: "1px solid var(--line)", alignItems: "center" }}>
        <div className="row g8" style={{ alignItems: "center", minWidth: 0 }}>
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo} alt="" style={{ height: 30, width: "auto", maxWidth: 130, objectFit: "contain" }} />
          ) : (
            <span className="avatar avatar-sq" style={{ width: 30, height: 30, background: accent, color: on }}>{initiales(name || "?")}</span>
          )}
          <span className="col" style={{ lineHeight: 1.15, minWidth: 0 }}>
            <span className="strong small truncate">{name || "Nom de l'espace"}</span>
            <span className="xs faint">{kindLabel}</span>
          </span>
        </div>
        <div className="row g6" style={{ alignItems: "center" }}>
          <span className="xs" style={{ padding: "3px 8px", borderRadius: 6, background: "var(--bg-3)" }}>Formations</span>
          <span className="xs faint" style={{ padding: "3px 8px" }}>Offres d'alternance</span>
          <span className="xs strong" style={{ padding: "5px 10px", borderRadius: 8, background: accent, color: on }}>Me pré-inscrire</span>
        </div>
      </div>
      {banner ? (
        <div style={{ height: 110, backgroundImage: `url("${banner.replace(/"/g, "%22")}")`, backgroundSize: "cover", backgroundPosition: "center" }} />
      ) : null}
      <div className="col g6" style={{ padding: "16px 14px 18px", background: "var(--bg)" }}>
        <span className="display" style={{ fontSize: 20, lineHeight: 1.1, fontWeight: 600 }}>{title.trim() || DEFAULT_CATALOG_TITLE}</span>
        {tagline.trim() ? <span className="small muted">{tagline.trim()}</span> : null}
        {intro.trim() ? <span className="xs muted" style={{ display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden", whiteSpace: "pre-line" }}>{intro.trim()}</span> : null}
        <div className="row g6 wrap" style={{ marginTop: 4 }}>
          <span className="xs" style={{ padding: "3px 10px", borderRadius: 99, background: accent, color: on }}>Alternance</span>
          <span className="xs" style={{ padding: "3px 10px", borderRadius: 99, border: "1px solid var(--line)" }}>Formation continue</span>
        </div>
      </div>
    </div>
  );
}
