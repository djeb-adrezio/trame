/** Score de robustesse de 0 à 4 (longueur et variété des caractères). */
export function passwordScore(p: string): number {
  if (!p) return 0;
  let s = 0;
  if (p.length >= 8) s++;
  if (p.length >= 12) s++;
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^\w\s]/].filter((r) => r.test(p)).length;
  if (kinds >= 2) s++;
  if (kinds >= 3 && p.length >= 10) s++;
  if (/^(.)\1+$/.test(p) || /^(?:12345678|motdepasse|password|azerty)/i.test(p)) s = Math.min(s, 1);
  return Math.min(4, s);
}

const LABELS = ["Trop court", "Faible", "Correct", "Bon", "Robuste"];

/** Jauge en 4 segments, façon maquette LienMagique. */
export function PasswordStrength({ value, id }: { value: string; id?: string }) {
  const score = passwordScore(value);
  return (
    <div className="col g6" id={id}>
      <div className="row g4" aria-hidden="true">
        {[1, 2, 3, 4].map((i) => (
          <span key={i} className={`progress ${score >= 3 ? "emeraude" : score === 2 ? "roi" : "rouge"}`} style={{ height: 4 }}>
            <span style={{ width: score >= i ? "100%" : "0%" }} />
          </span>
        ))}
      </div>
      <span className="xs muted" aria-live="polite">{value ? `${LABELS[score]} · ` : ""}8 caractères minimum ; 12 avec chiffres et symboles pour un mot de passe robuste</span>
    </div>
  );
}
