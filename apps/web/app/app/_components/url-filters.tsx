"use client";
import { Search } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

function useSetParam() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const set = (key: string, value: string | null) => {
    const p = new URLSearchParams(params.toString());
    if (value) p.set(key, value);
    else p.delete(key);
    p.delete("page");
    const qs = p.toString();
    start(() => router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false }));
  };
  return { set, params, pending };
}

/** Champ de recherche synchronisé avec l'URL (?q=…), avec temporisation. */
export function SearchParamInput({ param = "q", placeholder = "Rechercher…", label = "Rechercher", style }: { param?: string; placeholder?: string; label?: string; style?: React.CSSProperties }) {
  const { set, params } = useSetParam();
  const [value, setValue] = useState(params.get(param) ?? "");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  return (
    <div className="input-wrap" style={{ flex: "1 1 240px", maxWidth: 360, ...style }}>
      <Search className="i i-sm" aria-hidden="true" />
      <input
        className="input"
        type="search"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(e) => {
          const v = e.target.value;
          setValue(v);
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(() => set(param, v.trim() || null), 300);
        }}
      />
    </div>
  );
}

/** Liste déroulante synchronisée avec l'URL. */
export function SelectParam({ param, options, label, allLabel = "Tous", style }: { param: string; options: { value: string; label: string }[]; label: string; allLabel?: string; style?: React.CSSProperties }) {
  const { set, params } = useSetParam();
  return (
    <select className="select" aria-label={label} style={{ width: "auto", minWidth: 160, ...style }} value={params.get(param) ?? ""} onChange={(e) => set(param, e.target.value || null)}>
      <option value="">{allLabel}</option>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

/** Segments (onglets compacts) synchronisés avec l'URL. */
export function SegParam({ param, options, label }: { param: string; options: { value: string; label: string }[]; label: string }) {
  const { set, params } = useSetParam();
  const current = params.get(param) ?? options[0]?.value ?? "";
  return (
    <div className="seg" role="tablist" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" role="tab" aria-selected={current === o.value} className={current === o.value ? "on" : undefined} onClick={() => set(param, o.value === options[0]?.value ? null : o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
