import type { Metadata } from "next";
import { MessagesPanel } from "@/lib/public/messages";
import { getMyLearner } from "@/lib/public/portal-data";
import { requireOrg } from "@/lib/session";
import { NoLearner } from "../../apprenant/_lib/blocks";

export const metadata: Metadata = { title: "Messages" };

export default async function CandidatMessagesPage() {
  const ctx = await requireOrg(["candidat"]);
  const me = await getMyLearner(ctx);
  if (!me) return <><h1 className="h1">Messages</h1><NoLearner what="candidat" /></>;
  return (
    <>
      <div className="page-h">
        <div className="col g4"><span className="eyebrow">{ctx.org.name}</span><h1 className="h1">Messages</h1></div>
        <span className="small muted">Vos échanges avec l'équipe d'admission</span>
      </div>
      <section className="card" style={{ maxWidth: 880 }} aria-label="Conversation avec l'équipe d'admission">
        <MessagesPanel orgId={ctx.org.id} threadKey={`learner:${me.learner.id}`} meUserId={ctx.user.id} path="/portail/candidat/messages" placeholder="Écrire à l'équipe d'admission…" />
      </section>
    </>
  );
}
