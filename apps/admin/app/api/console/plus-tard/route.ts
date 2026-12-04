import { completeLogin } from "@/lib/login";
import { canPostpone2fa, consoleRoleOf, getSession } from "@/lib/session";

/**
 * Développement uniquement : reporte l'activation du double facteur pour la
 * session en cours (équivalent du lien « Plus tard », utile aux tests curl).
 */
export async function POST() {
  if (!canPostpone2fa()) return Response.json({ message: "Le double facteur est obligatoire en production." }, { status: 403 });
  const s = await getSession();
  const role = consoleRoleOf(s?.user as { email: string; role?: string | null } | undefined);
  if (!s || !role) return Response.json({ message: "Session console requise." }, { status: 401 });
  if ((s.user as { twoFactorEnabled?: boolean | null }).twoFactorEnabled) return Response.json({ message: "Double facteur déjà activé : saisissez votre code." }, { status: 409 });
  await completeLogin({ id: s.session.id, expiresAt: s.session.expiresAt, userId: s.user.id }, "plus-tard", { id: s.user.id, name: s.user.name, role });
  return Response.json({ ok: true, message: "Activation du double facteur reportée pour cette session." });
}
