"use client";
import { Check, ChevronDown, CornerDownLeft, Plus } from "lucide-react";
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { QUICK_META, QuickCreateDialog, type Created, type QuickCreateSpec } from "./quick-create";

export type { Created, QuickCreateSpec };

export type CreatableOption = {
  value: string;
  label: string;
  /** Précision affichée sous le libellé (commune, formation…), prise en compte par la recherche. */
  hint?: string;
  /** Regroupement (formation d'une session, site d'une salle…). */
  group?: string;
  disabled?: boolean;
  meta?: Record<string, string | null>;
};

type Item =
  | { type: "empty"; key: string; label: string }
  | { type: "option"; key: string; option: CreatableOption }
  | { type: "free"; key: string; label: string; value: string }
  | { type: "create"; key: string; label: string; disabled?: boolean };

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/**
 * Champ de sélection avec recherche qui permet de créer l'élément manquant sans quitter
 * le formulaire : la dernière option « + Créer “…” » ouvre une modale de création rapide,
 * puis l'élément créé est ajouté à la liste et sélectionné.
 *
 * - Clavier : ↑ ↓ pour parcourir, Entrée pour choisir, Échap pour fermer, Début / Fin.
 * - Envoie la valeur choisie sous `name` (champ caché) ; `required` est vérifié par le navigateur.
 * - Contrôlé (`value` + `onChange`) ou non (`defaultValue`).
 */
export function CreatableSelect({
  id, name, options, value: valueProp, defaultValue = "", onChange, placeholder = "Choisir…", emptyLabel, required, disabled,
  ariaLabel, create, onCreated, allowFree, form, style, noResultsLabel = "Aucun résultat",
}: {
  id?: string;
  name?: string;
  options: CreatableOption[];
  value?: string;
  defaultValue?: string;
  onChange?: (value: string, option: CreatableOption | null) => void;
  placeholder?: string;
  /** Libellé du choix vide (« Aucune », « À définir »…). Sans lui, le choix vide n'est pas proposé. */
  emptyLabel?: string;
  required?: boolean;
  disabled?: boolean;
  ariaLabel?: string;
  /** Création à la volée via une modale. */
  create?: QuickCreateSpec;
  onCreated?: (c: Created) => void;
  /** Autorise une valeur libre (« Utiliser “…” »), sans création en base. */
  allowFree?: boolean;
  form?: string;
  style?: CSSProperties;
  noResultsLabel?: string;
}) {
  const autoId = useId();
  const inputId = id ?? `cs-${autoId}`;
  const listId = `${inputId}-liste`;
  const [inner, setInner] = useState(defaultValue);
  const value = valueProp ?? inner;
  const [created, setCreated] = useState<CreatableOption[]>([]);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [dialog, setDialog] = useState<{ initial: string } | null>(null);
  const [rect, setRect] = useState<{ left: number; top: number; width: number; above: boolean; maxHeight: number } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const all = useMemo(() => {
    const known = new Set(options.map((o) => o.value));
    return [...options, ...created.filter((c) => !known.has(c.value))];
  }, [options, created]);
  const selected = all.find((o) => o.value === value) ?? null;
  const selectedLabel = selected ? selected.label : value && allowFree ? value : "";

  const items = useMemo<Item[]>(() => {
    const q = norm(query);
    const out: Item[] = [];
    if (emptyLabel && !q) out.push({ type: "empty", key: "__vide", label: emptyLabel });
    const matches = q ? all.filter((o) => norm(`${o.label} ${o.hint ?? ""} ${o.group ?? ""}`).includes(q)) : all;
    // Regroupement stable : ordre d'apparition des groupes.
    const groups = [...new Set(matches.map((o) => o.group ?? ""))];
    for (const g of groups) for (const o of matches.filter((m) => (m.group ?? "") === g)) out.push({ type: "option", key: `o-${o.value}`, option: o });
    const typed = query.trim();
    if (allowFree && typed && !all.some((o) => norm(o.label) === q)) out.push({ type: "free", key: "__libre", label: `Utiliser « ${typed} »`, value: typed });
    if (create) {
      const meta = QUICK_META[create.kind];
      out.push({ type: "create", key: "__creer", label: typed ? `Créer « ${typed} »` : (create.label ?? meta.option) });
    }
    return out;
  }, [query, all, emptyLabel, allowFree, create]);

  const enabled = (i: number) => {
    const it = items[i];
    return !!it && !(it.type === "option" && it.option.disabled) && !(it.type === "create" && it.disabled);
  };
  const step = (from: number, dir: 1 | -1) => {
    for (let i = from + dir, n = 0; n < items.length; i += dir, n++) {
      const j = (i + items.length) % items.length;
      if (enabled(j)) return j;
    }
    return from;
  };

  const place = useCallback(() => {
    const el = inputRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const below = window.innerHeight - r.bottom - 12;
    const above = r.top - 12;
    const showAbove = below < 220 && above > below;
    setRect({ left: r.left, top: showAbove ? r.top - 6 : r.bottom + 6, width: r.width, above: showAbove, maxHeight: Math.max(140, Math.min(300, showAbove ? above : below)) });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    place();
    const onMove = () => place();
    window.addEventListener("resize", onMove);
    window.addEventListener("scroll", onMove, true);
    return () => { window.removeEventListener("resize", onMove); window.removeEventListener("scroll", onMove, true); };
  }, [open, place]);

  // Option active toujours visible.
  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  const setValue = (v: string, option: CreatableOption | null) => {
    if (valueProp === undefined) setInner(v);
    onChange?.(v, option);
  };

  const openList = () => {
    if (disabled) return;
    const idx = items.findIndex((it) => it.type === "option" && it.option.value === value);
    setActive(idx >= 0 ? idx : enabled(0) ? 0 : step(0, 1));
    setOpen(true);
  };
  const close = () => { setOpen(false); setQuery(""); };

  const choose = (it: Item | undefined) => {
    if (!it) return;
    if (it.type === "option") { if (it.option.disabled) return; setValue(it.option.value, it.option); close(); return; }
    if (it.type === "empty") { setValue("", null); close(); return; }
    if (it.type === "free") { setValue(it.value, { value: it.value, label: it.value }); close(); return; }
    if (it.disabled) return;
    const initial = query.trim();
    close();
    setDialog({ initial });
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return;
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        if (!open) openList(); else setActive((a) => step(a, 1));
        break;
      case "ArrowUp":
        e.preventDefault();
        if (!open) openList(); else setActive((a) => step(a, -1));
        break;
      case "Home":
        if (open) { e.preventDefault(); setActive(step(-1, 1)); }
        break;
      case "End":
        if (open) { e.preventDefault(); setActive(step(items.length, -1)); }
        break;
      case "Enter":
        // Jamais d'envoi du formulaire parent depuis ce champ.
        e.preventDefault();
        if (open) choose(items[active]); else openList();
        break;
      case "Escape":
        if (open) { e.preventDefault(); e.stopPropagation(); close(); }
        break;
      case "Tab":
        if (open) close();
        break;
    }
  };

  const onCreatedItem = (c: Created) => {
    const opt: CreatableOption = { value: `${create?.valuePrefix ?? ""}${c.id}`, label: c.label, hint: c.hint, group: c.group, meta: c.meta };
    setCreated((xs) => [...xs.filter((x) => x.value !== opt.value), opt]);
    setValue(opt.value, opt);
    onCreated?.(c);
  };

  const activeItem = open ? items[active] : undefined;
  let lastGroup: string | undefined;

  return (
    <div style={{ position: "relative", width: "100%", ...style }}>
      <input
        ref={inputRef}
        id={inputId}
        type="text"
        className="input"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-haspopup="listbox"
        aria-activedescendant={activeItem ? `${inputId}-${activeItem.key}` : undefined}
        aria-label={ariaLabel}
        aria-required={required || undefined}
        autoComplete="off"
        spellCheck={false}
        disabled={disabled}
        required={required}
        form={form}
        value={open ? query : selectedLabel}
        placeholder={open ? selectedLabel || placeholder : emptyLabel && !required ? emptyLabel : placeholder}
        onChange={(e) => { setQuery(e.target.value); if (!open) setOpen(true); setActive(0); }}
        onClick={() => (open ? close() : openList())}
        onKeyDown={onKeyDown}
        onBlur={(e) => { if (!listRef.current?.contains(e.relatedTarget as Node | null)) close(); }}
        style={{ paddingRight: 34, cursor: disabled ? "not-allowed" : "pointer", textOverflow: "ellipsis" }}
      />
      <ChevronDown className="i i-sm" aria-hidden="true" style={{ position: "absolute", right: 11, top: "50%", transform: `translateY(-50%) rotate(${open ? 180 : 0}deg)`, color: "var(--text-4)", pointerEvents: "none", transition: "transform .15s" }} />
      {name ? <input type="hidden" name={name} value={value} form={form} /> : null}

      {mounted && open && rect ? createPortal(
        <div
          ref={listRef}
          id={listId}
          role="listbox"
          aria-label={ariaLabel ? `Choix : ${ariaLabel}` : "Choix possibles"}
          onMouseDown={(e) => e.preventDefault()}
          className="t-root menu-pop"
          style={{
            position: "fixed", left: rect.left, width: Math.max(rect.width, 220), zIndex: 120,
            ...(rect.above ? { bottom: window.innerHeight - rect.top, transformOrigin: "bottom center" } : { top: rect.top, transformOrigin: "top center" }),
            maxHeight: rect.maxHeight, overflowY: "auto", padding: 6,
            border: "1px solid var(--line)", borderRadius: 14,
          }}
        >
          {items.filter((it) => it.type === "option").length === 0 && query.trim() ? (
            <div className="small muted" role="presentation" style={{ padding: "8px 10px" }}>{noResultsLabel} pour « {query.trim()} ».</div>
          ) : null}
          {items.map((it, i) => {
            const isActive = i === active;
            const header = it.type === "option" && it.option.group && it.option.group !== lastGroup ? (lastGroup = it.option.group) : null;
            if (it.type === "option" && !it.option.group) lastGroup = undefined;
            const isSel = it.type === "option" ? it.option.value === value : it.type === "empty" ? value === "" : false;
            const isDisabled = !enabled(i);
            return (
              <div key={it.key}>
                {it.type === "create" && items.length > 1 ? <div role="presentation" style={{ height: 1, background: "var(--line)", margin: "6px 4px" }} /> : null}
                {header ? <div role="presentation" className="eyebrow" style={{ padding: "8px 10px 4px" }}>{header}</div> : null}
                <div
                  id={`${inputId}-${it.key}`}
                  role="option"
                  aria-selected={isSel}
                  aria-disabled={isDisabled || undefined}
                  data-index={i}
                  onMouseEnter={() => { if (!isDisabled) setActive(i); }}
                  onClick={() => choose(it)}
                  className="row g8"
                  style={{
                    padding: "8px 10px", borderRadius: 8, cursor: isDisabled ? "not-allowed" : "pointer", opacity: isDisabled ? 0.5 : 1,
                    background: isActive ? "var(--bg-3)" : "transparent",
                    color: it.type === "create" ? "var(--roi)" : it.type === "empty" ? "var(--text-3)" : "var(--text)",
                    fontWeight: it.type === "create" ? 600 : undefined,
                  }}
                >
                  {it.type === "create" ? <Plus className="i i-sm" aria-hidden="true" style={{ flex: "none" }} /> : null}
                  <span className="col grow" style={{ minWidth: 0 }}>
                    <span className="small truncate">{it.type === "option" ? it.option.label : it.label}</span>
                    {it.type === "option" && it.option.hint ? <span className="xs faint truncate">{it.option.hint}</span> : null}
                  </span>
                  {isSel ? <Check className="i i-sm" aria-hidden="true" style={{ flex: "none", color: "var(--emeraude)" }} /> : null}
                  {isActive && !isSel ? <CornerDownLeft className="i i-sm faint" aria-hidden="true" style={{ flex: "none" }} /> : null}
                </div>
              </div>
            );
          })}
        </div>,
        document.body,
      ) : null}

      {create ? (
        <QuickCreateDialog
          spec={create}
          open={!!dialog}
          initial={dialog?.initial}
          onClose={() => setDialog(null)}
          onCreated={onCreatedItem}
        />
      ) : null}
    </div>
  );
}
