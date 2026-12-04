import { dateCourte, heure } from "@trame/core";
import { Badge, Card, Empty } from "@trame/ui";
import { ClipboardCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { requireOrg } from "@/lib/session";
import { dayBounds, jourAbrege } from "@/lib/public/time";
import { attendanceCounts, courseState, rollOpen, rosterSizes, trainerCourses } from "../_lib/data";

export const metadata: Metadata = { title: "Émargement" };

export default async function EmargementList() {
  const ctx = await requireOrg(["formateur"]);
  const now = new Date();
  const { end } = dayBounds(now);
  const list = (await trainerCourses(ctx, new Date(now.getTime() - 21 * 86_400_000), end)).reverse();
  const [counts, sizes] = await Promise.all([
    attendanceCounts(ctx.org.id, list.map((r) => r.c.id)),
    rosterSizes(ctx.org.id, [...new Set(list.map((r) => r.c.sessionId))]),
  ]);

  return (
    <>
      <div className="page-h">
        <div className="col g4"><span className="eyebrow">Trois dernières semaines</span><h1 className="h1">Émargement</h1></div>
      </div>
      <p className="muted" style={{ maxWidth: 760 }}>Faites l'appel de chaque cours, puis signez la feuille : elle sert de preuve de réalisation (Qualiopi) et déclenche les alertes d'absence auprès des employeurs.</p>
      <Card flush>
        {list.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Date</th><th>Cours</th><th>Groupe</th><th>Appel</th><th>État</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {list.map((r) => {
                  const st = courseState(r.c, now);
                  const size = sizes.get(r.c.sessionId) ?? 0;
                  const n = counts.get(r.c.id) ?? 0;
                  const complete = size > 0 && n >= size;
                  const notYet = !rollOpen(r.c, now);
                  return (
                    <tr key={r.c.id}>
                      <td><span className="strong">{jourAbrege(r.c.startsAt)} {dateCourte(r.c.startsAt)}</span><br /><span className="xs muted mono">{heure(r.c.startsAt)} – {heure(r.c.endsAt)}</span></td>
                      <td style={{ whiteSpace: "normal", minWidth: 200 }}>{r.c.title}</td>
                      <td className="small">{r.s.name}</td>
                      <td>
                        {st.key === "annule" ? <Badge tone="outline">Annulé</Badge>
                          : complete ? <Badge tone="emeraude" dot>{r.c.status === "terminee" ? "Feuille signée" : "Complet"} · {n}/{size}</Badge>
                          : notYet ? <Badge>Pas encore ouvert</Badge>
                          : <Badge tone="rouge" dot>À compléter · {n}/{size}</Badge>}
                      </td>
                      <td><Badge tone={st.tone}>{st.label}</Badge></td>
                      <td className="r">{st.key !== "annule" ? <Link className={complete ? "btn btn-sm" : "btn btn-sm btn-primary"} href={`/portail/formateur/emargement/${r.c.id}`}>{complete ? "Consulter" : "Faire l'appel"}</Link> : null}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : <div className="p20"><Empty icon={ClipboardCheck} title="Aucun cours récent">Vos cours des trois dernières semaines apparaîtront ici.</Empty></div>}
      </Card>
    </>
  );
}
