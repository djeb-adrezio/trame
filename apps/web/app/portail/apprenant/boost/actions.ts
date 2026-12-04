"use server";
import { boostText } from "@trame/ai";
import { heure, nombre } from "@trame/core";
import { getMyLearner } from "@/lib/public/portal-data";
import { jourLong } from "@/lib/public/time";
import { requireOrg } from "@/lib/session";
import { aJustifier, attendanceStats, moyenne, myAttendance, myGrades, myLivret, nextCourses, note, sur20 } from "../_lib/data";

export type BoostTurn = { role: "user" | "boost"; text: string; fallback?: boolean };

/** Question de l'apprenant à Boost, avec le contexte de SON parcours uniquement. */
export async function askBoost(history: BoostTurn[], question: string): Promise<BoostTurn> {
  const ctx = await requireOrg(["apprenant"]);
  const q = question.trim().slice(0, 1000);
  if (!q) return { role: "boost", text: "Posez-moi une question sur votre parcours : planning, notes, absences, livret…" };
  const me = await getMyLearner(ctx);
  if (!me) return { role: "boost", text: "Votre compte n'est relié à aucune fiche apprenant : je ne peux pas encore consulter votre parcours.", fallback: true };

  const [courses, grades, att, livret] = await Promise.all([nextCourses(ctx, me, 6), myGrades(ctx, me), myAttendance(ctx, me), myLivret(ctx, me)]);
  const stats = attendanceStats(att);
  const avg = moyenne(grades);
  const weak = grades.filter((g) => { const v = sur20(g); return v != null && v < 10; }).map((g) => `${g.e.title} (${note(sur20(g))}/20)`);
  const toJustify = att.filter(aJustifier);
  const pendingLivret = livret.filter((e) => !e.learnerSignedAt).map((e) => e.period);

  const facts = [
    `Centre : ${ctx.org.name}`,
    `Apprenant : ${me.learner.firstName} ${me.learner.lastName}`,
    `Formation : ${me.formation?.title ?? "non renseignée"}${me.formation?.rhythm ? ` (rythme : ${me.formation.rhythm})` : ""}`,
    `Session : ${me.session ? `${me.session.name}, du ${me.session.startDate} au ${me.session.endDate}` : "non renseignée"}`,
    `Étape du parcours : ${me.learner.filStep}`,
    me.company ? `Entreprise : ${me.company.name}${me.company.city ? ` (${me.company.city})` : ""}` : "Pas d'entreprise renseignée",
    me.tutor ? `Maître d'apprentissage : ${me.tutor.firstName} ${me.tutor.lastName}` : "",
    `Prochains cours : ${courses.length ? courses.map((c) => `${jourLong(c.c.startsAt)} ${heure(c.c.startsAt)}-${heure(c.c.endsAt)} « ${c.c.title} »${c.roomName ? ` en ${c.roomName}` : ""}${c.c.trainerName ? ` avec ${c.c.trainerName}` : ""}`).join(" ; ") : "aucun programmé"}`,
    `Moyenne générale : ${avg == null ? "pas encore de note" : `${note(avg, 2)}/20`} sur ${grades.length} évaluation(s)`,
    weak.length ? `Notes sous la moyenne : ${weak.join(", ")}` : "",
    `Assiduité : ${stats.taux == null ? "aucun émargement" : `${Math.round(stats.taux * 100)} % de présence`}, ${stats.absent} absence(s), ${stats.retard} retard(s), ${toJustify.length} absence(s) à justifier`,
    pendingLivret.length ? `Livret d'apprentissage à signer : ${pendingLivret.join(", ")}` : "Livret d'apprentissage à jour",
  ].filter(Boolean).join("\n");

  const convo = history.slice(-6).map((t) => `${t.role === "user" ? "Apprenant" : "Boost"} : ${t.text}`).join("\n");
  const prompt = `Données du parcours (source : trame, ne rien inventer au-delà) :\n${facts}\n\n${convo ? `Échange précédent :\n${convo}\n\n` : ""}Question de l'apprenant : ${q}`;
  const system = "Tu réponds à un apprenant (vouvoiement, français simple, 120 mots maximum). Appuie-toi uniquement sur les données fournies. Si l'information manque, dis-le et oriente vers la scolarité via la messagerie du portail. Ne donne jamais d'information sur d'autres apprenants.";

  // Repli sans IA : réponse construite à partir des données.
  const lower = q.toLowerCase();
  let fallback: string;
  if (/absen|retard|justif/.test(lower)) {
    fallback = toJustify.length
      ? `Vous avez ${toJustify.length} absence(s) à justifier. Déposez un justificatif depuis la page Assiduité ; la scolarité l'examinera.`
      : `Votre taux de présence est de ${stats.taux == null ? "—" : `${Math.round(stats.taux * 100)} %`}, avec ${stats.absent} absence(s) et ${stats.retard} retard(s). Aucune absence n'attend de justificatif.`;
  } else if (/note|moyenne|bulletin|examen/.test(lower)) {
    fallback = avg == null ? "Vous n'avez pas encore de note enregistrée." : `Votre moyenne générale est de ${note(avg, 2)}/20 sur ${grades.length} évaluation(s).${weak.length ? ` À retravailler : ${weak.slice(0, 3).join(", ")}.` : ""}`;
  } else if (/cours|planning|demain|semaine|salle|horaire/.test(lower)) {
    const c = courses[0];
    fallback = c ? `Votre prochain cours : « ${c.c.title} », ${jourLong(c.c.startsAt)} de ${heure(c.c.startsAt)} à ${heure(c.c.endsAt)}${c.roomName ? `, ${c.roomName}` : ""}.` : "Aucun cours n'est programmé pour le moment.";
  } else if (/livret|tuteur|entreprise/.test(lower)) {
    fallback = pendingLivret.length ? `Votre livret attend votre signature pour : ${pendingLivret.join(", ")}.` : `Votre livret est à jour.${me.tutor ? ` Votre maître d'apprentissage est ${me.tutor.firstName} ${me.tutor.lastName}.` : ""}`;
  } else {
    fallback = `Vous suivez ${me.formation?.title ?? "votre formation"}. Moyenne : ${avg == null ? "—" : `${note(avg, 2)}/20`} · présence : ${stats.taux == null ? "—" : `${nombre(stats.taux * 100)} %`}. Pour toute autre question, écrivez à l'équipe via la messagerie.`;
  }

  const res = await boostText({ organizationId: ctx.org.id, userId: ctx.user.id, feature: "portail.apprenant" }, prompt, { system, fast: true, maxTokens: 400, fallback });
  const text = res.data?.trim() || fallback;
  return { role: "boost", text, fallback: res.fallback || !res.ok };
}
