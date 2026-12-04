/**
 * Aperçu dans un navigateur (`pnpm --filter desktop vite`, développement uniquement) :
 * simule le processus Rust pour travailler l'interface sans lancer Tauri.
 * Ajouter `?ecran=activation|hors-ligne|parametres|blocage|web` à l'URL pour choisir l'écran.
 * Mises à jour : `?maj=1` (version disponible au démarrage), `?maj=auto` (installation automatique,
 * mise à jour prête), `?maj=hors-ligne` (serveur injoignable), `?maj=aucune` (pas de release),
 * `?maj=signature` (signature refusée à l'installation). Sans paramètre : application à jour.
 * Ce module n'est jamais inclus dans la version construite (import dynamique sous `import.meta.env.DEV`).
 */
import type { Mark, OfflineData, OfflinePack, Snapshot, UpdateInfo } from "./types";

type Listener = (payload: unknown) => void;
const listeners = new Map<string, Set<Listener>>();
export function mockListen(event: string, cb: Listener): () => void {
  const set = listeners.get(event) ?? new Set();
  set.add(cb);
  listeners.set(event, set);
  return () => set.delete(cb);
}
function emit(event: string, payload: unknown) {
  listeners.get(event)?.forEach((cb) => cb(payload));
}

const params = new URLSearchParams(location.search);
const screen = params.get("ecran") ?? "hors-ligne";
const maj = params.get("maj");
/** Aujourd'hui à h:m, heure de La Réunion (h ≥ 24 : jours suivants). */
const at = (h: number, m = 0) => {
  const ymd = new Intl.DateTimeFormat("en-CA", { timeZone: "Indian/Reunion" }).format(new Date());
  const base = new Date(`${ymd}T00:00:00+04:00`).getTime();
  return new Date(base + (h * 60 + m) * 60_000).toISOString();
};
const NAMES = [
  ["Mathieu", "Boyer"], ["Inès", "Mussard"], ["Kévin", "Grondin"], ["Mélissa", "Maillot"],
  ["Florian", "Valama"], ["Kelly", "Lauret"], ["Aurélien", "Turpin"], ["Dylan", "Fontaine"],
];
const learners = NAMES.map(([firstName, lastName], i) => ({ id: `l${i}`, firstName, lastName, disability: i === 3 }));
const ids = learners.map((l) => l.id);
const pack: OfflinePack = {
  generatedAt: new Date(Date.now() - 42 * 60_000).toISOString(),
  expiresAt: new Date(Date.now() + 10 * 86_400_000).toISOString(),
  period: { from: at(0), to: at(72), days: 3 },
  organization: { id: "org", name: "Lékol Pro", slug: "lekol-pro" },
  user: { id: "u", name: "David Rivière", role: "formateur", ownCoursesOnly: true },
  courses: [
    { id: "c1", title: "Animer et dynamiser l'offre commerciale", module: "Bloc 2", sessionId: "s1", sessionName: "BTS MCO 1", formationTitle: "BTS MCO", trainerName: "David Rivière", roomName: "Salle Vanille", siteName: "Site de Saint-Denis", siteCity: "Saint-Denis", startsAt: at(8), endsAt: at(12), mode: "presentiel", status: "prevue", learnerIds: ids },
    { id: "c2", title: "Gérer l'unité commerciale", module: "Bloc 3", sessionId: "s1", sessionName: "BTS MCO 1", formationTitle: "BTS MCO", trainerName: "David Rivière", roomName: "Salle Letchi", siteName: "Site de Saint-Denis", siteCity: "Saint-Denis", startsAt: at(13), endsAt: at(17), mode: "presentiel", status: "prevue", learnerIds: ids },
    { id: "c3", title: "Relation client à distance", module: "Bloc 1", sessionId: "s1", sessionName: "BTS MCO 1", formationTitle: "BTS MCO", trainerName: "David Rivière", roomName: null, siteName: null, siteCity: null, startsAt: at(32), endsAt: at(36), mode: "distanciel", status: "prevue", learnerIds: ids },
  ],
  learners,
  attendance: [{ courseId: "c1", learnerId: "l0", status: "present", method: "qr", signedAt: at(7, 54) }],
};
const marks: Mark[] = [
  { clientId: "m1", courseId: "c1", learnerId: "l1", status: "present", signedAt: at(8, 2), state: "pending" },
  { clientId: "m2", courseId: "c1", learnerId: "l5", status: "absent", signedAt: at(8, 3), state: "pending" },
  { clientId: "m3", courseId: "c1", learnerId: "l3", status: "retard", signedAt: at(8, 22), state: "synced" },
];

const NEXT = "0.1.42";
const NOTES = [
  "- Mises à jour automatiques : trame se met à jour sans rien télécharger à la main.",
  "- Émargement hors ligne : saisie plus rapide des retards.",
  "- Corrections de la barre de titre sous macOS.",
].join("\n");
let upd: UpdateInfo = {
  canInstall: true,
  phase: maj === "auto" ? "ready" : "idle",
  currentVersion: "0.1.0",
  version: maj === "auto" ? NEXT : null,
  notes: maj === "auto" ? NOTES : null,
  date: maj === "auto" ? new Date(Date.now() - 3_600_000).toISOString() : null,
  downloaded: 0,
  total: null,
  error: null,
  errorCode: null,
  lastCheckMs: Date.now() - 2 * 3_600_000,
  autoInstall: maj === "auto",
};

let snap: Snapshot = {
  appVersion: "0.1.0",
  defaultServerUrl: "https://trame-web.vercel.app",
  serverUrl: screen === "activation" ? null : "https://trame-web.vercel.app",
  activated: screen !== "activation",
  keyHint: "TRM-HDKN-••••-UJWY",
  device: { id: "trm-3f1c9a0e5b7d4c2a8e6f1b3d5a7c9e0f2468ace013579bdf", hostname: "PC-ACCUEIL", os: "Windows 11 Famille (10.0.26300)", appVersion: "0.1.0" },
  deviceName: "PC-ACCUEIL",
  org: { id: "org", name: "Lékol Pro", slug: "lekol-pro" },
  licence: { plan: "pro", planLabel: "Pro", expiresAt: "2027-10-16T20:00:00Z", maxActivations: 15, activeDevices: 7 },
  licenceStatus: screen === "blocage" ? "revoque" : "actif",
  licenceMessage: screen === "blocage" ? "Ce poste a été révoqué. Contactez l'administrateur de votre espace pour le réactiver ou saisissez une nouvelle clé." : null,
  activatedAtMs: Date.now() - 5 * 86_400_000,
  lastCheckMs: Date.now() - 4 * 60_000,
  lastCheckOkMs: Date.now() - 4 * 60_000,
  online: screen !== "hors-ligne",
  onlineKnown: true,
  pending: 2,
  rejected: 0,
  lastSyncMs: Date.now() - 12_000,
  lastSyncMessage: null,
  pack: { generatedAt: pack.generatedAt, expiresAt: pack.expiresAt, fetchedMs: Date.now(), courses: 3, learners: 8, userName: "David Rivière" },
  webSession: { userName: "David Rivière", initials: "DR", email: "formateur@lekol.re", role: "formateur", roleLabel: "Formateur", orgName: "Lékol Pro", orgId: "org", unreadNotifications: 2, unreadMessages: 0 },
  layout: "full",
  update: upd,
};

function update(patch: Partial<Snapshot>) {
  snap = { ...snap, ...patch, pending: marks.filter((m) => m.state === "pending").length };
  emit("trame://state", snap);
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function setUpd(patch: Partial<UpdateInfo>) {
  upd = { ...upd, ...patch };
  snap = { ...snap, update: upd };
  emit("trame://update", upd);
}

/** Erreurs simulées, mêmes codes et messages que src-tauri/src/updates.rs. */
const UPDATE_ERRORS: Record<string, { status: number; code: string; message: string }> = {
  "hors-ligne": { status: 0, code: "maj_hors_ligne", message: "Impossible de joindre le serveur des mises à jour. Vérifiez la connexion internet, puis réessayez." },
  aucune: { status: 404, code: "maj_aucune_version", message: "Aucune version de trame n'est encore publiée en ligne." },
  signature: { status: 422, code: "maj_signature", message: "La signature de la mise à jour est invalide : elle a été refusée par sécurité et rien n'a été installé." },
};

async function mockCheck(): Promise<UpdateInfo> {
  setUpd({ phase: "checking" });
  await wait(900);
  const err = maj && maj !== "signature" ? UPDATE_ERRORS[maj] : undefined;
  if (err) {
    setUpd({ phase: "idle", error: err.message, errorCode: err.code, lastCheckMs: Date.now() });
    throw err;
  }
  if (maj === "1" || maj === "auto" || maj === "signature") {
    setUpd({ phase: upd.phase === "ready" ? "ready" : "available", version: NEXT, notes: NOTES, date: new Date().toISOString(), error: null, errorCode: null, lastCheckMs: Date.now() });
  } else {
    setUpd({ phase: "idle", version: null, notes: null, error: null, errorCode: null, lastCheckMs: Date.now() });
  }
  return upd;
}

// Recherche silencieuse quelques secondes après le démarrage (comme l'application).
if (maj) setTimeout(() => { mockCheck().catch(() => {}); }, 1500);

export async function mockCall(cmd: string, args?: Record<string, unknown>): Promise<unknown> {
  await wait(120);
  switch (cmd) {
    case "get_state": return snap;
    case "check_connectivity":
      if (screen === "parametres") setTimeout(() => emit("trame://action", { name: "settings" }), 300);
      return screen === "web" || screen === "parametres" ? snap.online : false;
    case "check_server": return String(args?.url ?? "").replace(/\/+$/, "");
    case "activate": {
      const a = args?.args as { key: string; organization?: unknown };
      if (a.key.endsWith("AAAA")) throw { status: 403, code: "licence_revoquee", message: "Cette clé de licence a été révoquée. Contactez votre administrateur ou le support trame." };
      if (!a.organization && a.key.endsWith("NEUF")) throw { status: 422, code: "espace_requis", message: "Cette clé ouvre un nouvel espace.", extra: { planLabel: "Pro" } };
      update({ activated: true, serverUrl: "http://localhost:3000" });
      return snap;
    }
    case "login": {
      const a = args?.args as { email: string; password: string; organizationId?: string };
      if (a.password === "faux") throw { status: 401, code: "identifiants_invalides", message: "Adresse e-mail ou mot de passe incorrect." };
      if (a.email.startsWith("multi") && !a.organizationId) {
        throw { status: 409, code: "choix_espace", message: "Vous faites partie de plusieurs espaces : choisissez celui de ce poste.", extra: { spaces: [{ id: "k", name: "Kour Formation", role: "direction" }, { id: "l", name: "Lékol Pro", role: "qualite" }] } };
      }
      if (a.email.startsWith("sanslicence")) throw { status: 403, code: "aucune_licence", message: "L'espace « Kour Formation » n'a pas de licence active pour l'application de bureau. Saisissez une clé de licence, ou demandez-en une à trame." };
      update({ activated: true, serverUrl: "https://trame-web.vercel.app" });
      return { snapshot: snap, handoff: "/api/desktop/session?code=apercu" };
    }
    case "open_backoffice": update({ layout: "bar" }); return null;
    case "show_panel": update({ layout: "full" }); return null;
    case "get_offline_data": return { pack, fetchedMs: Date.now(), marks, lastSyncMs: snap.lastSyncMs, lastSyncMessage: null } satisfies OfflineData;
    case "mark_attendance": {
      const a = args?.args as Mark;
      const i = marks.findIndex((m) => m.courseId === a.courseId && m.learnerId === a.learnerId);
      const m: Mark = { ...a, state: "pending" };
      if (i >= 0) marks[i] = m; else marks.push(m);
      update({});
      return snap;
    }
    case "sync_now": {
      marks.forEach((m) => { if (m.state === "pending") m.state = "synced"; });
      update({ lastSyncMs: Date.now() });
      return { sent: 2, synced: 2, rejected: 0, pending: 0, message: "2 émargements synchronisés." };
    }
    case "refresh_pack": return snap.pack;
    case "check_licence": return snap;
    case "clear_rejected": return snap;
    case "reset_device": update({ activated: false }); return snap;
    case "check_update": return mockCheck();
    case "set_auto_update": setUpd({ autoInstall: Boolean(args?.enabled) }); return snap;
    case "set_banner": return null;
    case "install_update": {
      const pending = marks.filter((m) => m.state === "pending").length;
      if (pending > 0 && !args?.force) {
        throw { status: 409, code: "emargements_en_attente", message: `${pending} émargement${pending > 1 ? "s" : ""} hors ligne ${pending > 1 ? "ne sont" : "n'est"} pas encore synchronisé${pending > 1 ? "s" : ""}. Synchronisez avant d'installer la mise à jour.` };
      }
      if (upd.phase !== "ready") {
        const total = 9_830_400;
        setUpd({ phase: "downloading", downloaded: 0, total, error: null, errorCode: null });
        for (let i = 1; i <= 20; i++) {
          await wait(140);
          setUpd({ downloaded: Math.round((total * i) / 20) });
        }
        if (maj === "signature") {
          const err = UPDATE_ERRORS.signature;
          setUpd({ phase: "available", error: err.message, errorCode: err.code });
          throw err;
        }
        setUpd({ phase: "ready" });
      }
      setUpd({ phase: "installing" });
      await wait(1600);
      // « Redémarrage » : la page se recharge sans la mise à jour simulée.
      location.href = `${location.pathname}?ecran=${screen}`;
      return null;
    }
    default: return null;
  }
}
