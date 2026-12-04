import { and, db, eq, gt, verification } from "@trame/db";

/**
 * GET /api/desktop/session?code=… — ouvre le back-office déjà connecté dans la fenêtre de
 * l'application de bureau, juste après POST /api/desktop/login. Code à usage unique, valable 2 minutes.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code") ?? "";
  const headers = new Headers({ "Cache-Control": "no-store" });
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(code)) {
    headers.set("Location", "/connexion");
    return new Response(null, { status: 303, headers });
  }
  const identifier = `desktop-handoff:${code}`;
  const [row] = await db.delete(verification)
    .where(and(eq(verification.identifier, identifier), gt(verification.expiresAt, new Date())))
    .returning({ value: verification.value });
  if (!row) {
    headers.set("Location", "/connexion");
    return new Response(null, { status: 303, headers });
  }
  let cookies: string[] = [];
  try { cookies = JSON.parse(row.value) as string[]; } catch { /* code corrompu : simple redirection */ }
  for (const c of cookies) headers.append("Set-Cookie", c);
  headers.set("Location", "/connexion/suite");
  return new Response(null, { status: 303, headers });
}
