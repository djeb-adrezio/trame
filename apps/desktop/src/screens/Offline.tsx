/**
 * Émargement hors ligne (maquettes/desktop/project/Emargement.dc.html, mode hors ligne).
 * Les cours et listes d'apprenants viennent du pack mis en cache ; chaque appel est
 * enregistré sur le poste puis envoyé au serveur dès que le réseau revient.
 */
import { dateLongue, depuis, fullName, heure, initiales } from "@trame/core";
import { Alert, Button, Empty, cn } from "@trame/ui";
import { ArrowRight, CalendarX2, CheckCheck, CloudOff, RefreshCw, UploadCloud, Wifi } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useToast } from "../components/Toasts";
import { api, newClientId } from "../lib/tauri";
import type { ApiError, AttendanceStatus, Mark, OfflineData, PackCourse, Snapshot } from "../lib/types";

const STATUSES: { key: AttendanceStatus; label: string; short: string }[] = [
  { key: "present", label: "Présent", short: "Présent" },
  { key: "retard", label: "En retard", short: "Retard" },
  { key: "absent", label: "Absent", short: "Absent" },
  { key: "excuse", label: "Absence excusée", short: "Excusé" },
];
const STATUS_LABEL: Record<AttendanceStatus, string> = { present: "Présent", retard: "Retard", absent: "Absent", excuse: "Excusé" };
const STATUS_BADGE: Record<AttendanceStatus, string> = {
  present: "badge badge-emeraude",
  retard: "badge badge-roi",
  absent: "badge badge-rouge",
  excuse: "badge",
};

const dayKey = (iso: string) => new Intl.DateTimeFormat("fr-CA", { timeZone: "Indian/Reunion" }).format(new Date(iso));

export function Offline({ snap, onBackToWeb }: { snap: Snapshot; onBackToWeb: () => void }) {
  const toast = useToast();
  const [data, setData] = useState<OfflineData | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState<"pack" | "sync" | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await api.getOfflineData());
    } catch (e) {
      toast({ tone: "error", title: "Lecture du cache impossible", body: (e as ApiError).message });
    }
  }, [toast]);

  // Relit les données locales à chaque changement d'état (saisie, synchronisation, nouveau pack).
  useEffect(() => { void load(); }, [load, snap.pending, snap.rejected, snap.pack?.fetchedMs, snap.lastSyncMs]);

  const pack = data?.pack ?? null;
  const courses = useMemo(() => pack?.courses ?? [], [pack]);
  const learners = useMemo(() => new Map((pack?.learners ?? []).map((l) => [l.id, l])), [pack]);
  const server = useMemo(() => new Map((pack?.attendance ?? []).map((a) => [`${a.courseId}|${a.learnerId}`, a])), [pack]);
  const marks = useMemo(() => new Map((data?.marks ?? []).map((m) => [`${m.courseId}|${m.learnerId}`, m])), [data]);

  useEffect(() => {
    if (!courses.length) return;
    if (selected && courses.some((c) => c.id === selected)) return;
    // cours en cours ou prochain cours, sinon le premier
    const now = Date.now();
    const current = courses.find((c) => new Date(c.endsAt).getTime() > now) ?? courses[0];
    setSelected(current.id);
  }, [courses, selected]);

  const days = useMemo(() => {
    const groups = new Map<string, PackCourse[]>();
    for (const c of courses) {
      const k = dayKey(c.startsAt);
      groups.set(k, [...(groups.get(k) ?? []), c]);
    }
    return [...groups.entries()];
  }, [courses]);

  const statusOf = (courseId: string, learnerId: string): { status: AttendanceStatus | null; mark: Mark | null; signedByLearner: boolean } => {
    const k = `${courseId}|${learnerId}`;
    const mark = marks.get(k) ?? null;
    const remote = server.get(k);
    if (mark && mark.state !== "rejected") return { status: mark.status, mark, signedByLearner: false };
    return { status: remote?.status ?? null, mark, signedByLearner: remote?.method === "qr" || remote?.method === "signature" };
  };

  async function mark(course: PackCourse, learnerId: string, status: AttendanceStatus) {
    try {
      await api.markAttendance({ clientId: newClientId(), courseId: course.id, learnerId, status, signedAt: new Date().toISOString() });
    } catch (e) {
      toast({ tone: "error", title: "Saisie non enregistrée", body: (e as ApiError).message });
    }
  }

  async function markAllPresent(course: PackCourse) {
    const todo = course.learnerIds.filter((id) => !statusOf(course.id, id).status);
    for (const id of todo) await mark(course, id, "present");
    if (todo.length) toast({ tone: "success", title: `${todo.length} apprenant${todo.length > 1 ? "s" : ""} marqué${todo.length > 1 ? "s" : ""} présent${todo.length > 1 ? "s" : ""}` });
  }

  async function refreshPack() {
    setBusy("pack");
    try {
      const s = await api.refreshPack();
      toast({ tone: "success", title: "Pack hors ligne à jour", body: `${s.courses} cours, ${s.learners} apprenants enregistrés sur ce poste.` });
    } catch (e) {
      toast({ tone: "error", title: "Pack non mis à jour", body: (e as ApiError).message });
    } finally {
      setBusy(null);
    }
  }

  async function sync() {
    setBusy("sync");
    try {
      const r = await api.syncNow();
      toast({ tone: r.rejected ? "error" : "success", title: "Synchronisation", body: r.message });
    } catch (e) {
      toast({ tone: "error", title: "Synchronisation impossible", body: (e as ApiError).message });
    } finally {
      setBusy(null);
    }
  }

  const offline = snap.onlineKnown && !snap.online;
  const course = courses.find((c) => c.id === selected) ?? null;
  const packExpired = pack ? new Date(pack.expiresAt).getTime() < Date.now() : false;
  const rejected = (data?.marks ?? []).filter((m) => m.state === "rejected");

  const counts = course
    ? course.learnerIds.reduce(
        (acc, id) => {
          const s = statusOf(course.id, id).status;
          if (s) acc[s]++;
          else acc.none++;
          return acc;
        },
        { present: 0, retard: 0, absent: 0, excuse: 0, none: 0 } as Record<AttendanceStatus | "none", number>,
      )
    : null;

  return (
    <div className="screen t-root">
      <div className="content" style={{ maxWidth: "none" }}>
        <div className="page-h">
          <div className="col g6">
            <span className="eyebrow">Émargement · {dateLongue(new Date())}</span>
            <h1 className="h1">Émargement hors ligne</h1>
          </div>
          <div className="row g8 wrap">
            <Button icon={RefreshCw} loading={busy === "pack"} disabled={offline || !!busy} onClick={refreshPack} title={offline ? "Disponible au retour du réseau" : undefined}>
              Mettre à jour le pack
            </Button>
            <Button icon={UploadCloud} loading={busy === "sync"} disabled={offline || !snap.pending || !!busy} onClick={sync}>
              Synchroniser{snap.pending ? ` (${snap.pending})` : ""}
            </Button>
            {!offline && (
              <Button variant="primary" onClick={onBackToWeb}>Revenir au back-office<ArrowRight className="i i-sm" aria-hidden /></Button>
            )}
          </div>
        </div>

        {offline ? (
          <div className="alert alert-rouge" style={{ alignItems: "center" }}>
            <CloudOff className="i" aria-hidden />
            <span className="grow small">
              <span className="strong">Mode hors ligne actif sur ce poste.</span> Les saisies sont enregistrées localement et partiront dès le retour du réseau
              {snap.pending ? ` (${snap.pending} en attente).` : "."}
            </span>
          </div>
        ) : (
          <div className="alert alert-roi" style={{ alignItems: "center" }}>
            <Wifi className="i" aria-hidden />
            <span className="grow small">
              <span className="strong">Connexion disponible.</span> Les saisies faites ici sont envoyées au serveur dans les secondes qui suivent.
              {snap.lastSyncMessage ? ` Dernier envoi : ${snap.lastSyncMessage}` : ""}
            </span>
          </div>
        )}

        {packExpired && (
          <Alert tone="rouge" title="Pack hors ligne expiré">
            Ce pack a été préparé il y a trop longtemps : le serveur refusera les nouvelles saisies. Reconnectez-vous au back-office pour le renouveler.
          </Alert>
        )}

        {rejected.length > 0 && (
          <Alert
            tone="rouge"
            title={`${rejected.length} saisie${rejected.length > 1 ? "s" : ""} refusée${rejected.length > 1 ? "s" : ""} par le serveur`}
            action={<Button size="sm" onClick={() => api.clearRejected().catch(() => {})}>J'ai compris, effacer</Button>}
          >
            <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
              {rejected.slice(0, 5).map((m) => {
                const l = learners.get(m.learnerId);
                return <li key={m.clientId}>{l ? fullName(l) : "Apprenant"} · {STATUS_LABEL[m.status]} — {m.message ?? "motif inconnu"}</li>;
              })}
            </ul>
          </Alert>
        )}

        {!pack ? (
          <div className="card">
            <Empty
              icon={CalendarX2}
              title="Aucun cours en cache sur ce poste"
              action={!offline ? <Button variant="primary" icon={RefreshCw} loading={busy === "pack"} onClick={refreshPack}>Préparer l'émargement hors ligne</Button> : undefined}
            >
              Le pack hors ligne se prépare automatiquement quand vous êtes connecté au back-office (équipe ou formateur).
              {offline ? " Il sera disponible au retour du réseau." : " Vous pouvez aussi le préparer maintenant."}
            </Empty>
          </div>
        ) : !courses.length ? (
          <div className="card">
            <Empty icon={CalendarX2} title="Aucun cours prévu">
              Aucun cours {pack.user.ownCoursesOnly ? "dont vous êtes l'intervenant " : ""}n'est prévu sur la période du pack ({pack.period.days} jour{pack.period.days > 1 ? "s" : ""}).
            </Empty>
          </div>
        ) : (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "flex-start" }}>
            <section className="card card-flush" style={{ flex: "1 1 280px", maxWidth: 380 }} aria-label="Feuilles d'émargement">
              <div className="h3" style={{ padding: "12px 16px", borderBottom: "1px solid var(--line)" }}>Feuilles</div>
              {days.map(([day, list]) => (
                <div key={day}>
                  <div className="eyebrow" style={{ padding: "10px 16px 4px" }}>{dateLongue(list[0].startsAt)}</div>
                  {list.map((c) => {
                    const done = c.learnerIds.filter((id) => statusOf(c.id, id).status).length;
                    const total = c.learnerIds.length || 1;
                    const pendingHere = (data?.marks ?? []).filter((m) => m.courseId === c.id && m.state === "pending").length;
                    return (
                      <button key={c.id} type="button" className={cn("sheet-item list-item", c.id === selected && "sel")} style={{ padding: "12px 16px", alignItems: "flex-start" }} onClick={() => setSelected(c.id)} aria-current={c.id === selected}>
                        <div className="col g4 grow" style={{ minWidth: 0 }}>
                          <span className="small strong truncate">{c.sessionName} · {c.title}</span>
                          <span className="xs faint">{heure(c.startsAt)} – {heure(c.endsAt)}{c.roomName ? ` · ${c.roomName}` : ""}{c.mode === "distanciel" ? " · classe virtuelle" : ""}</span>
                          <div className="progress" style={{ height: 4 }}><span style={{ width: `${Math.round((done / total) * 100)}%`, background: done === c.learnerIds.length && done > 0 ? "var(--emeraude)" : "var(--ink)" }} /></div>
                        </div>
                        {pendingHere > 0 ? <span className="badge badge-roi">{pendingHere} à envoyer</span> : <span className="badge">{done}/{c.learnerIds.length}</span>}
                      </button>
                    );
                  })}
                </div>
              ))}
            </section>

            {course && counts && (
              <section className="card" style={{ flex: "999 1 620px", gap: 16 }} aria-label="Feuille sélectionnée">
                <div className="card-h">
                  <div className="col g2">
                    <span className="h2">{course.sessionName} — {course.title}</span>
                    <span className="small muted">
                      {dateLongue(course.startsAt)} · {heure(course.startsAt)} – {heure(course.endsAt)}
                      {course.siteName ? ` · ${course.siteName}` : ""}{course.roomName ? `, ${course.roomName}` : ""}
                      {course.trainerName ? ` · Formateur : ${course.trainerName}` : ""}
                    </span>
                  </div>
                  <Button size="sm" icon={CheckCheck} onClick={() => markAllPresent(course)} disabled={!counts.none}>
                    Marquer les autres présents
                  </Button>
                </div>
                <div className="row g16 wrap small">
                  <span><span className="strong num">{counts.present}</span> <span className="muted">présent{counts.present > 1 ? "s" : ""}</span></span>
                  <span><span className="strong num">{counts.retard}</span> <span className="muted">retard{counts.retard > 1 ? "s" : ""}</span></span>
                  <span><span className="strong num c-rouge">{counts.absent}</span> <span className="muted">absent{counts.absent > 1 ? "s" : ""}</span></span>
                  <span><span className="strong num">{counts.excuse}</span> <span className="muted">excusé{counts.excuse > 1 ? "s" : ""}</span></span>
                  <span className="faint">{counts.none} sans saisie</span>
                </div>
                {course.learnerIds.length === 0 ? (
                  <Empty title="Aucun apprenant dans ce groupe">Aucun apprenant en formation n'est inscrit dans ce groupe.</Empty>
                ) : (
                  <div className="table-wrap">
                    <table className="table">
                      <thead>
                        <tr><th>Apprenant</th><th>Statut</th><th>Saisie</th><th className="r">Appel</th></tr>
                      </thead>
                      <tbody>
                        {course.learnerIds.map((id) => {
                          const l = learners.get(id);
                          const name = l ? fullName(l) : "Apprenant";
                          const st = statusOf(course.id, id);
                          return (
                            <tr key={id}>
                              <td>
                                <div className="row g10">
                                  <span className="avatar">{initiales(name)}</span>
                                  <span className="strong">{name}</span>
                                  {l?.disability && <span className="badge badge-mauve" title="Aménagements handicap">RQTH</span>}
                                </div>
                              </td>
                              <td>{st.status ? <span className={STATUS_BADGE[st.status]}>{STATUS_LABEL[st.status]}</span> : <span className="faint small">—</span>}</td>
                              <td className="small">
                                {st.mark?.state === "pending" && <span className="badge badge-roi" title={`Saisi ${depuis(st.mark.signedAt)}`}><span className="dot dot-roi" />En attente</span>}
                                {st.mark?.state === "synced" && <span className="badge badge-emeraude" title={st.mark.message ?? undefined}><span className="dot dot-emeraude" />Synchronisé</span>}
                                {st.mark?.state === "rejected" && <span className="badge badge-rouge" title={st.mark.message ?? undefined}>Refusé</span>}
                                {!st.mark && st.status && <span className="muted">{st.signedByLearner ? "Signé par l'apprenant" : "Déjà enregistré"}</span>}
                              </td>
                              <td className="r">
                                <div className="row g4" style={{ justifyContent: "flex-end" }} role="group" aria-label={`Statut de ${name}`}>
                                  {STATUSES.map((s) => (
                                    <button
                                      key={s.key}
                                      type="button"
                                      className={cn("att", s.key, st.status === s.key && "on")}
                                      aria-pressed={st.status === s.key}
                                      title={st.signedByLearner ? "L'apprenant a déjà signé : sa signature fait foi." : s.label}
                                      disabled={st.signedByLearner || packExpired}
                                      onClick={() => mark(course, id, s.key)}
                                    >
                                      {s.short}
                                    </button>
                                  ))}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
                <div className="card-sunk row between wrap g8 small">
                  <span className="muted">
                    Pack préparé {depuis(pack.generatedAt)} pour <span className="strong">{pack.user.name}</span>
                    {pack.user.ownCoursesOnly ? " (ses cours uniquement)" : ""} · valable jusqu'au {dateLongue(pack.expiresAt)}
                  </span>
                  <span className="faint">Saisie manuelle par l'équipe — tracée « hors ligne » pour Qualiopi.</span>
                </div>
              </section>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
