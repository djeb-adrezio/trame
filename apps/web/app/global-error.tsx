"use client";

/**
 * Erreur dans le layout racine : page autonome (le layout et ses feuilles de style ne sont pas
 * rendus), d'où les styles en ligne. Même esprit que les autres écrans : halos discrets, carte arrondie.
 */
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="fr">
      <body style={{ margin: 0, fontFamily: "Inter, -apple-system, Segoe UI, Arial, sans-serif", color: "#0A0A0B", WebkitFontSmoothing: "antialiased",
        background: "radial-gradient(900px 480px at 12% -10%, rgba(109, 40, 217, .08), transparent 60%), radial-gradient(800px 420px at 100% 0%, rgba(29, 78, 216, .06), transparent 60%), #FAFAFA" }}>
        <main style={{ minHeight: "100dvh", display: "flex", alignItems: "center", justifyContent: "center", boxSizing: "border-box",
          padding: "max(24px, env(safe-area-inset-top)) max(20px, env(safe-area-inset-right)) max(24px, env(safe-area-inset-bottom)) max(20px, env(safe-area-inset-left))" }}>
          <div style={{ width: "100%", maxWidth: 420, boxSizing: "border-box", padding: 32, borderRadius: 22, textAlign: "center",
            display: "flex", flexDirection: "column", alignItems: "center", gap: 12,
            background: "rgba(255, 255, 255, .86)", border: "1px solid rgba(228, 228, 231, .7)",
            boxShadow: "0 1px 2px rgba(10, 10, 11, .04), 0 8px 24px -6px rgba(10, 10, 11, .10), 0 24px 48px -12px rgba(10, 10, 11, .08)" }}>
            <h1 style={{ fontSize: 24, lineHeight: 1.15, letterSpacing: "-.02em", margin: 0 }}>Un problème est survenu</h1>
            <p style={{ color: "#52525B", maxWidth: 360, margin: 0, lineHeight: 1.5 }}>trame n'a pas pu s'afficher. Réessayez dans un instant.</p>
            <button type="button" onClick={reset} style={{ marginTop: 8, minHeight: 46, background: "#0A0A0B", color: "#fff", border: 0, borderRadius: 14, padding: "0 22px", fontSize: 15, fontWeight: 600, cursor: "pointer" }}>Réessayer</button>
          </div>
        </main>
      </body>
    </html>
  );
}
