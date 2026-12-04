import { randomBytes } from "node:crypto";
import { PLANS } from "@trame/core";
import { and, count, db, eq, isNull, licence, licenceActivation, member, organization, session, tenant, verification } from "@trame/db";
import { auth } from "@/lib/auth";
import { clientIp, fail, ok, rateLimited, readJson } from "@/lib/desktop/http";
import { activateDevice, DesktopError, HEARTBEAT_SECONDS, licenceStatus } from "@/lib/desktop/licence";
import { loginSchema } from "@/lib/desktop/schemas";

/** Rôles qui utilisent l'application de bureau (équipe et formateurs). */
const PORTAL_ONLY = new Set(["apprenant", "tuteur", "candidat"]);
const PLAN_RANK: Record<string, number> = { reseau: 4, pro: 3, essentiel: 2, essai: 1 };
const HANDOFF_SECONDS = 120;

/**
 * POST /api/desktop/login — première connexion d'un poste avec un compte trame.
 *
 * Corps : { email, password, organizationId?, deviceId, deviceName, os?, appVersion? }
 * 1. vérifie les identifiants (Better Auth) ;
 * 2. choisit l'espace (demande le choix s'il y en a plusieurs) ;
 * 3. trouve la licence de bureau de l'espace et active le poste (même règle que /activate) ;
 * 4. renvoie le jeton de poste et un code à usage unique (2 min) qui ouvre le back-office déjà connecté
 *    (GET /api/desktop/session?code=…), sans ressaisir le mot de passe dans la fenêtre.
 */
export async function POST(req: Request) {
  const ip = clientIp(req);
  if (rateLimited(`login:${ip}`, 10, 60_000)) {
    return fail(429, "trop_de_tentatives", "Trop de tentatives de connexion. Patientez une minute avant de réessayer.");
  }
  const body = await readJson(req, loginSchema, 16 * 1024);
  if (!body.ok) return body.response;
  const input = body.data;

  // 1. Identifiants
  const signIn = await auth.api.signInEmail({
    body: { email: input.email, password: input.password, rememberMe: true },
    headers: new Headers({ "user-agent": `trame-bureau/${input.appVersion ?? "?"} (${input.os ?? "?"})`, "x-forwarded-for": ip }),
    asResponse: true,
  });
  const data = (await signIn.clone().json().catch(() => null)) as
    | { token?: string; twoFactorRedirect?: boolean; user?: { id: string; name: string; email: string }; message?: string; code?: string }
    | null;
  if (!signIn.ok || !data) {
    if (signIn.status === 403) return fail(403, "email_non_verifie", "Votre adresse e-mail n'est pas encore vérifiée. Ouvrez le lien reçu par e-mail, puis réessayez.");
    if (signIn.status === 429) return fail(429, "trop_de_tentatives", "Trop de tentatives de connexion. Patientez une minute avant de réessayer.");
    return fail(401, "identifiants_invalides", "Adresse e-mail ou mot de passe incorrect.");
  }
  if (data.twoFactorRedirect || !data.token || !data.user) {
    return fail(403, "double_facteur", "Ce compte utilise la double authentification : activez ce poste avec une clé de licence, puis connectez-vous dans le back-office.");
  }
  const token = data.token;
  const dropSession = () => db.delete(session).where(eq(session.token, token));

  try {
    // 2. Espace
    const spaces = await db
      .select({ id: organization.id, name: organization.name, slug: organization.slug, role: member.role, status: tenant.status })
      .from(member)
      .innerJoin(organization, eq(organization.id, member.organizationId))
      .leftJoin(tenant, eq(tenant.id, organization.id))
      .where(eq(member.userId, data.user.id));
    const eligible = spaces.filter((s) => !s.role.split(",").every((r) => PORTAL_ONLY.has(r.trim())));
    if (!eligible.length) {
      await dropSession();
      return fail(403, "aucun_espace", "Ce compte n'appartient à l'équipe d'aucun centre. L'application de bureau est réservée à l'équipe et aux formateurs.");
    }
    const chosen = input.organizationId
      ? eligible.find((s) => s.id === input.organizationId)
      : eligible.length === 1 ? eligible[0] : undefined;
    if (!chosen) {
      await dropSession();
      return fail(409, "choix_espace", "Vous faites partie de plusieurs espaces : choisissez celui de ce poste.", {
        spaces: eligible.map((s) => ({ id: s.id, name: s.name, role: s.role })),
      });
    }
    if (chosen.status === "suspendu") {
      await dropSession();
      return fail(403, "espace_suspendu", `L'espace « ${chosen.name} » est suspendu. Contactez le support trame.`);
    }

    // 3. Licence de l'espace : celle où ce poste est déjà actif, sinon celle qui a des postes libres.
    const lics = await db.select().from(licence).where(eq(licence.organizationId, chosen.id));
    const usable = lics.filter((l) => !licenceStatus(l, chosen.status));
    if (!usable.length) {
      await dropSession();
      return fail(403, "aucune_licence", `L'espace « ${chosen.name} » n'a pas de licence active pour l'application de bureau. Saisissez une clé de licence, ou demandez-en une à trame.`);
    }
    const ranked = await Promise.all(usable.map(async (l) => {
      const [mine] = await db.select({ id: licenceActivation.id }).from(licenceActivation)
        .where(and(eq(licenceActivation.licenceId, l.id), eq(licenceActivation.deviceId, input.deviceId), isNull(licenceActivation.revokedAt))).limit(1);
      const [{ n } = { n: 0 }] = await db.select({ n: count() }).from(licenceActivation)
        .where(and(eq(licenceActivation.licenceId, l.id), isNull(licenceActivation.revokedAt)));
      return { l, score: (mine ? 1000 : 0) + (n < l.maxActivations ? 100 : 0) + (PLAN_RANK[l.plan] ?? 0) };
    }));
    ranked.sort((a, b) => b.score - a.score);
    const lic = ranked[0]!.l;

    const r = await activateDevice({ key: lic.key, deviceId: input.deviceId, deviceName: input.deviceName, os: input.os, appVersion: input.appVersion }, ip);

    // 4. Session du back-office : espace actif + code à usage unique pour la fenêtre de l'application.
    await db.update(session).set({ activeOrganizationId: chosen.id }).where(eq(session.token, token));
    // Le cookie de cache de session contient encore l'ancien espace actif : on ne le transmet pas.
    const cookies = signIn.headers.getSetCookie().filter((c) => !/session_data=/i.test(c));
    const code = randomBytes(24).toString("base64url");
    const now = new Date();
    await db.insert(verification).values({
      id: crypto.randomUUID(), identifier: `desktop-handoff:${code}`, value: JSON.stringify(cookies),
      expiresAt: new Date(now.getTime() + HANDOFF_SECONDS * 1000), createdAt: now, updatedAt: now,
    });

    return ok({
      ok: true,
      token: r.token,
      key: lic.key,
      activationId: r.activationId,
      reactivated: r.reactivated,
      organization: r.organization,
      licence: r.licence,
      heartbeatSeconds: HEARTBEAT_SECONDS,
      user: { name: data.user.name, email: data.user.email },
      handoff: `/api/desktop/session?code=${code}`,
      message: `Poste ${r.reactivated ? "réactivé" : "activé"} sur l'espace « ${r.organization.name} » (offre ${PLANS[lic.plan as keyof typeof PLANS]?.label ?? lic.plan}).`,
    });
  } catch (e) {
    await dropSession().catch(() => {});
    if (e instanceof DesktopError) return fail(e.status, e.code, e.message, e.extra);
    console.error("[desktop/login]", e);
    return fail(500, "erreur_serveur", "La connexion a échoué à cause d'une erreur du serveur. Réessayez dans quelques instants.");
  }
}
