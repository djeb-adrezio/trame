import { fullName, initiales, isStaff, roleLabel } from "@trame/core";
import { and, asc, course, db, desc, eq, ilike, inArray, learner, member, message, ne, or, tutor, user } from "@trame/db";
import { z } from "zod";
import { apiContext, learnerOf, tutorsOf } from "@/lib/api/context";
import { ACTIVE_STEPS } from "@/lib/api/courses";
import { ApiError, forbidden, handle, notFound, ok, readJson, readQuery } from "@/lib/api/http";
import { notify } from "@/lib/api/notify";
import type { ContactsResponse, MessagesResponse, ThreadResponse, ThreadSummary } from "@/lib/api/types";
import type { OrgContext } from "@/lib/session";

/**
 * Fils de discussion (`message.thread_key`) :
 * - `learner:<id>` : un apprenant et l'équipe du centre ;
 * - `tutor:<id>`   : un tuteur et l'équipe du centre ;
 * - `dm:<userA>:<userB>` : message direct entre deux comptes de l'espace.
 */
type Me = { ctx: OrgContext; learnerId: string | null; tutorIds: string[] };

async function me(ctx: OrgContext): Promise<Me> {
  const l = ctx.role === "apprenant" || ctx.role === "candidat" ? await learnerOf(ctx) : null;
  const tutors = ctx.role === "tuteur" ? await tutorsOf(ctx) : [];
  return { ctx, learnerId: l?.id ?? null, tutorIds: tutors.map((t) => t.id) };
}

function ownKeys(m: Me) {
  return [...(m.learnerId ? [`learner:${m.learnerId}`] : []), ...m.tutorIds.map((t) => `tutor:${t}`)];
}

/** Condition SQL : messages de l'espace visibles par l'utilisateur. */
function visibleMessages(m: Me) {
  const id = m.ctx.user.id;
  const conds = [
    eq(message.fromUserId, id),
    eq(message.toUserId, id),
    ilike(message.threadKey, `dm:%${id}%`),
    ...(ownKeys(m).length ? [inArray(message.threadKey, ownKeys(m))] : []),
    // L'équipe du centre partage la boîte des apprenants et des tuteurs.
    ...(isStaff(m.ctx.role) ? [ilike(message.threadKey, "learner:%"), ilike(message.threadKey, "tutor:%")] : []),
  ];
  return and(eq(message.organizationId, m.ctx.org.id), or(...conds));
}

function dmKey(a: string, b: string) {
  return `dm:${[a, b].sort().join(":")}`;
}

async function canAccess(m: Me, key: string) {
  if (ownKeys(m).includes(key)) return true;
  if (key.startsWith("dm:") && key.split(":").includes(m.ctx.user.id)) return true;
  const [row] = await db.select({ id: message.id }).from(message).where(and(visibleMessages(m), eq(message.threadKey, key))).limit(1);
  return !!row;
}

/** Titre d'un fil, vu par l'utilisateur. */
async function titles(m: Me, keys: string[], lastByKey: Map<string, typeof message.$inferSelect>) {
  const out = new Map<string, { title: string; subtitle: string | null; group: boolean }>();
  const learnerIds = keys.filter((k) => k.startsWith("learner:")).map((k) => k.slice(8));
  const tutorIds = keys.filter((k) => k.startsWith("tutor:")).map((k) => k.slice(6));
  const dmUsers = keys.filter((k) => k.startsWith("dm:")).flatMap((k) => k.split(":").slice(1)).filter((u) => u !== m.ctx.user.id);
  const ls = learnerIds.length ? await db.select().from(learner).where(and(eq(learner.organizationId, m.ctx.org.id), inArray(learner.id, learnerIds))) : [];
  const ts = tutorIds.length ? await db.select().from(tutor).where(and(eq(tutor.organizationId, m.ctx.org.id), inArray(tutor.id, tutorIds))) : [];
  const us = dmUsers.length
    ? await db.select({ id: user.id, name: user.name, role: member.role }).from(user).innerJoin(member, and(eq(member.userId, user.id), eq(member.organizationId, m.ctx.org.id))).where(inArray(user.id, dmUsers))
    : [];
  for (const k of keys) {
    const last = lastByKey.get(k);
    if (k.startsWith("learner:")) {
      const l = ls.find((x) => x.id === k.slice(8));
      if (m.learnerId && k === `learner:${m.learnerId}`) {
        const other = last && last.fromUserId !== m.ctx.user.id ? last.fromName : null;
        out.set(k, { title: other ?? `Équipe ${m.ctx.org.name}`, subtitle: "Équipe pédagogique", group: false });
      } else out.set(k, { title: l ? fullName(l) : "Apprenant", subtitle: "Apprenant·e", group: false });
    } else if (k.startsWith("tutor:")) {
      const t = ts.find((x) => x.id === k.slice(6));
      if (m.tutorIds.includes(k.slice(6))) out.set(k, { title: `Relations entreprises · ${m.ctx.org.name}`, subtitle: "Équipe du centre", group: false });
      else out.set(k, { title: t ? `${fullName(t)} · tuteur` : "Tuteur", subtitle: "Maître d'apprentissage", group: false });
    } else if (k.startsWith("dm:")) {
      const other = us.find((u) => k.split(":").includes(u.id) && u.id !== m.ctx.user.id);
      out.set(k, { title: other?.name ?? "Conversation", subtitle: other ? roleLabel(other.role) : null, group: false });
    } else {
      out.set(k, { title: last?.subject ?? "Conversation", subtitle: null, group: true });
    }
  }
  return out;
}

function unreadFor(m: Me, x: typeof message.$inferSelect) {
  if (x.readAt || x.fromUserId === m.ctx.user.id) return false;
  return x.toUserId === m.ctx.user.id || (!!m.learnerId && x.toLearnerId === m.learnerId) || (x.toUserId == null && x.toLearnerId == null);
}

const Query = z.object({
  thread: z.string().min(3).max(200).optional(),
  contacts: z.enum(["1", "true"]).optional(),
});

/**
 * GET /api/v1/messages — fils de discussion.
 * GET /api/v1/messages?thread=… — messages d'un fil (marqués comme lus).
 * GET /api/v1/messages?contacts=1 — destinataires possibles d'un nouveau message.
 */
export const GET = handle(async (req) => {
  const ctx = await apiContext();
  const q = readQuery(req, Query);
  const m = await me(ctx);
  if (q.contacts) return ok(await contacts(m));

  if (q.thread) {
    if (!(await canAccess(m, q.thread))) throw notFound("Conversation");
    const rows = await db
      .select()
      .from(message)
      .where(and(eq(message.organizationId, ctx.org.id), eq(message.threadKey, q.thread)))
      .orderBy(asc(message.createdAt))
      .limit(300);
    const unreadIds = rows.filter((x) => unreadFor(m, x)).map((x) => x.id);
    if (unreadIds.length) await db.update(message).set({ readAt: new Date() }).where(and(eq(message.organizationId, ctx.org.id), inArray(message.id, unreadIds)));
    const last = rows[rows.length - 1];
    const t = (await titles(m, [q.thread], new Map(last ? [[q.thread, last]] : []))).get(q.thread)!;
    const body: ThreadResponse = {
      thread: { key: q.thread, ...t, initials: initiales(t.title), lastBody: last?.body ?? "", lastAt: (last?.createdAt ?? new Date()).toISOString(), lastFromMe: last?.fromUserId === ctx.user.id, unread: 0 },
      messages: rows.map((x) => ({ id: x.id, body: x.body, fromName: x.fromName, fromMe: x.fromUserId === ctx.user.id, createdAt: x.createdAt.toISOString(), readAt: x.readAt?.toISOString() ?? null })),
    };
    return ok(body);
  }

  const rows = await db.select().from(message).where(visibleMessages(m)).orderBy(desc(message.createdAt)).limit(500);
  const lastByKey = new Map<string, typeof message.$inferSelect>();
  const unread = new Map<string, number>();
  for (const x of rows) {
    if (!lastByKey.has(x.threadKey)) lastByKey.set(x.threadKey, x);
    if (unreadFor(m, x)) unread.set(x.threadKey, (unread.get(x.threadKey) ?? 0) + 1);
  }
  const keys = [...lastByKey.keys()].slice(0, 60);
  const t = await titles(m, keys, lastByKey);
  const threads: ThreadSummary[] = keys.map((k) => {
    const last = lastByKey.get(k)!;
    const info = t.get(k)!;
    return {
      key: k,
      ...info,
      initials: initiales(info.title),
      lastBody: last.body,
      lastAt: last.createdAt.toISOString(),
      lastFromMe: last.fromUserId === ctx.user.id,
      unread: unread.get(k) ?? 0,
    };
  });
  const body: MessagesResponse = { threads };
  return ok(body);
});

async function contacts(m: Me): Promise<ContactsResponse> {
  const ctx = m.ctx;
  const rows = await db
    .select({ userId: user.id, name: user.name, role: member.role })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .where(and(eq(member.organizationId, ctx.org.id), ne(member.userId, ctx.user.id)))
    .orderBy(asc(user.name));
  let allowed: Set<string> | null = null;
  if (ctx.role === "formateur") {
    // Équipe + apprenants des promotions où le formateur intervient.
    const sessions = await db.selectDistinct({ id: course.sessionId }).from(course).where(and(eq(course.organizationId, ctx.org.id), eq(course.trainerUserId, ctx.user.id)));
    const ls = sessions.length
      ? await db.select({ userId: learner.userId }).from(learner).where(and(eq(learner.organizationId, ctx.org.id), inArray(learner.sessionId, sessions.map((s) => s.id)), inArray(learner.filStep, ACTIVE_STEPS)))
      : [];
    allowed = new Set(ls.map((l) => l.userId).filter((u): u is string => !!u));
  }
  const list = rows.filter((r) => {
    if (isStaff(ctx.role)) return true;
    if (isStaff(r.role) || r.role === "formateur") return true;
    return allowed?.has(r.userId) ?? false;
  });
  return { contacts: list.slice(0, 200).map((r) => ({ userId: r.userId, name: r.name, roleLabel: roleLabel(r.role), initials: initiales(r.name) })) };
}

const Body = z
  .object({
    body: z.string().trim().min(1, "Le message est vide.").max(4000, "Message trop long (4 000 caractères maximum)."),
    threadKey: z.string().min(3).max(200).optional(),
    toUserId: z.string().min(1).max(64).optional(),
  })
  .refine((b) => !(b.threadKey && b.toUserId), { message: "Indiquez un fil ou un destinataire, pas les deux." });

/** POST /api/v1/messages — envoyer un message (dans un fil existant, à un contact, ou à l'équipe du centre). */
export const POST = handle(async (req) => {
  const ctx = await apiContext();
  const body = await readJson(req, Body);
  const m = await me(ctx);

  let threadKey = body.threadKey;
  let toUserId: string | null = null;
  let toLearnerId: string | null = null;

  if (body.toUserId) {
    const [target] = await db.select({ userId: member.userId }).from(member).where(and(eq(member.organizationId, ctx.org.id), eq(member.userId, body.toUserId))).limit(1);
    if (!target) throw notFound("Destinataire");
    const allowed = (await contacts(m)).contacts.some((c) => c.userId === body.toUserId);
    if (!allowed) throw forbidden("Vous ne pouvez pas écrire directement à cette personne.");
    threadKey = dmKey(ctx.user.id, body.toUserId);
    toUserId = body.toUserId;
  } else if (!threadKey) {
    // Sans destinataire : le fil de l'apprenant ou du tuteur avec l'équipe.
    threadKey = ownKeys(m)[0];
    if (!threadKey) throw new ApiError(422, "Choisissez un destinataire.");
  }

  if (!body.toUserId) {
    if (!(await canAccess(m, threadKey))) throw notFound("Conversation");
    if (threadKey.startsWith("dm:")) {
      toUserId = threadKey.split(":").slice(1).find((u) => u !== ctx.user.id) ?? null;
    } else if (threadKey.startsWith("learner:") && !ownKeys(m).includes(threadKey)) {
      toLearnerId = threadKey.slice(8);
      const [l] = await db.select({ userId: learner.userId }).from(learner).where(and(eq(learner.id, toLearnerId), eq(learner.organizationId, ctx.org.id))).limit(1);
      toUserId = l?.userId ?? null;
    } else if (threadKey.startsWith("tutor:") && !ownKeys(m).includes(threadKey)) {
      const [t] = await db.select({ userId: tutor.userId }).from(tutor).where(and(eq(tutor.id, threadKey.slice(6)), eq(tutor.organizationId, ctx.org.id))).limit(1);
      toUserId = t?.userId ?? null;
    } else {
      // Message vers l'équipe : on répond à la dernière personne de l'équipe ayant écrit.
      const [last] = await db
        .select({ fromUserId: message.fromUserId })
        .from(message)
        .where(and(eq(message.organizationId, ctx.org.id), eq(message.threadKey, threadKey), ne(message.fromUserId, ctx.user.id)))
        .orderBy(desc(message.createdAt))
        .limit(1);
      toUserId = last?.fromUserId ?? null;
    }
  }

  const [created] = await db
    .insert(message)
    .values({ organizationId: ctx.org.id, threadKey, fromUserId: ctx.user.id, fromName: ctx.user.name, toUserId, toLearnerId, channel: "app", body: body.body })
    .returning();
  if (toUserId) await notify(ctx.org.id, [{ userId: toUserId, kind: "info", title: `Nouveau message de ${ctx.user.name}`, body: body.body.slice(0, 140), href: "/messages" }]);

  return ok({
    ok: true,
    threadKey,
    message: { id: created!.id, body: created!.body, fromName: created!.fromName, fromMe: true, createdAt: created!.createdAt.toISOString(), readAt: null },
  }, 201);
});

