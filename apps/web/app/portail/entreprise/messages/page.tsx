import { Card } from "@trame/ui";
import type { Metadata } from "next";
import { requireOrg } from "@/lib/session";
import { MessagesPanel } from "@/lib/public/messages";
import { loadTutorSpace } from "../_lib/data";
import { NoTutor } from "../_lib/ui";

export const metadata: Metadata = { title: "Messages" };

export default async function MessagesPage() {
  const ctx = await requireOrg(["tuteur"]);
  const { tutors } = await loadTutorSpace(ctx);
  return (
    <>
      <div className="page-h">
        <div className="col g4"><span className="eyebrow">Échanges avec {ctx.org.name}</span><h1 className="h1">Messages</h1></div>
      </div>
      {!tutors.length ? <NoTutor orgName={ctx.org.name} /> : tutors.map((t) => (
        <Card key={t.t.id}>
          <div className="card-h">
            <div className="col g2"><h2 className="h3">Équipe relations entreprises</h2><span className="xs muted">{t.c.name} · réponse habituelle sous 48 h ouvrées</span></div>
          </div>
          <MessagesPanel orgId={ctx.org.id} threadKey={`tutor:${t.t.id}`} meUserId={ctx.user.id} path="/portail/entreprise/messages"
            placeholder="Écrire au centre : visite en entreprise, planning, absence…" />
        </Card>
      ))}
    </>
  );
}
