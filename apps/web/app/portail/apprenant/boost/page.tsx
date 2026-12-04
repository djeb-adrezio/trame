import { Zap } from "lucide-react";
import type { Metadata } from "next";
import { getMyLearner } from "@/lib/public/portal-data";
import { requireOrg } from "@/lib/session";
import { NoLearner } from "../_lib/blocks";
import { BoostChat } from "./boost-chat";

export const metadata: Metadata = { title: "Boost" };

export default async function BoostPage() {
  const ctx = await requireOrg(["apprenant"]);
  const me = await getMyLearner(ctx);
  return (
    <>
      <div className="page-h">
        <div className="row g10">
          <span className="boost-mark" style={{ width: 36, height: 36, borderRadius: 10 }} aria-hidden="true"><Zap className="i" /></span>
          <div className="col g2"><h1 className="h1">Boost</h1><span className="xs faint">Votre assistant IA · il ne consulte que les données de votre parcours chez {ctx.org.name}</span></div>
        </div>
      </div>
      {me ? <BoostChat userName={ctx.user.name} firstName={me.learner.firstName} /> : <NoLearner />}
    </>
  );
}
