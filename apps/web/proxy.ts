import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Garde légère (présence du cookie) : la vérification complète de la session
 * et du rôle est faite côté serveur dans chaque layout (lib/session.ts).
 */
export function proxy(req: NextRequest) {
  const cookie = getSessionCookie(req, { cookiePrefix: "trame" });
  if (!cookie) {
    const url = new URL("/connexion", req.url);
    url.searchParams.set("retour", req.nextUrl.pathname + req.nextUrl.search);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/app/:path*", "/portail/:path*", "/espaces"] };
