"use client";

/** Erreur dans le layout racine : page autonome (le layout n'est pas rendu). */
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="fr">
      <body style={{ margin: 0, fontFamily: "Inter, Segoe UI, Arial, sans-serif", background: "#FAFAFA", color: "#0A0A0B" }}>
        <main style={{ minHeight: "100dvh", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 24, textAlign: "center", gap: 12 }}>
          <h1 style={{ fontSize: 22, margin: 0 }}>Un problème est survenu</h1>
          <p style={{ color: "#6B6B73", maxWidth: 420, margin: 0 }}>La console n'a pas pu s'afficher. Réessayez dans un instant.</p>
          <button type="button" onClick={reset} style={{ marginTop: 8, background: "#0A0A0B", color: "#fff", border: 0, borderRadius: 10, padding: "10px 18px", fontWeight: 600, cursor: "pointer" }}>Réessayer</button>
        </main>
      </body>
    </html>
  );
}
