/**
 * État de chargement instantané du back-office : la barre latérale et la barre du haut restent en place,
 * seul le contenu affiche un squelette. Il sert aussi de limite de préchargement aux liens du menu.
 */
export default function Loading() {
  return (
    <div className="col g16" role="status" aria-live="polite" aria-label="Chargement de la page">
      <div className="col g8">
        <span className="skeleton" style={{ width: 180, height: 14 }} />
        <span className="skeleton" style={{ width: 320, height: 30 }} />
        <span className="skeleton" style={{ width: 420, maxWidth: "100%", height: 14 }} />
      </div>
      <div className="grid cols-auto-s">
        {[0, 1, 2, 3].map((i) => <span key={i} className="skeleton" style={{ height: 92 }} />)}
      </div>
      <span className="skeleton" style={{ height: 360 }} />
    </div>
  );
}
