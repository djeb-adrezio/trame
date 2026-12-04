import { releveResponse } from "@/lib/pedago/releve";
import { orgForApi } from "@/lib/session";

/** Relevé de notes individuel d'un candidat (PDF), après signature du PV. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string; learnerId: string }> }) {
  const ctx = await orgForApi("staff");
  if (!ctx) return new Response("Accès refusé.", { status: 401 });
  const { id, learnerId } = await params;
  return releveResponse(ctx, id, learnerId);
}
