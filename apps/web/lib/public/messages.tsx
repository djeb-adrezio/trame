import "server-only";
import { depuis, initiales } from "@trame/core";
import { and, asc, db, eq, isNull, message, ne, or } from "@trame/db";
import { Empty } from "@trame/ui";
import { MessageSquare } from "lucide-react";
import { after } from "next/server";
import { MessageComposer } from "./message-composer";

/** Messages d'un fil, du plus ancien au plus récent (filtré par espace). */
export async function getThread(orgId: string, threadKey: string, limit = 200) {
  const rows = await db.select().from(message)
    .where(and(eq(message.organizationId, orgId), eq(message.threadKey, threadKey)))
    .orderBy(asc(message.createdAt))
    .limit(limit);
  return rows;
}

/** Marque comme lus les messages reçus d'un fil (après le rendu). */
export function markThreadRead(orgId: string, threadKey: string, meUserId: string) {
  after(async () => {
    try {
      await db.update(message).set({ readAt: new Date() }).where(and(
        eq(message.organizationId, orgId), eq(message.threadKey, threadKey), isNull(message.readAt),
        or(isNull(message.fromUserId), ne(message.fromUserId, meUserId)),
      ));
    } catch { /* sans gravité */ }
  });
}

type Msg = Awaited<ReturnType<typeof getThread>>[number];

/** Liste de messages façon messagerie (les miens à droite, en noir). */
export function ThreadView({ messages, meUserId, emptyText = "Aucun message pour l'instant." }: { messages: Msg[]; meUserId: string; emptyText?: string }) {
  if (!messages.length) return <Empty icon={MessageSquare} title="Pas encore d'échange">{emptyText}</Empty>;
  return (
    <ol className="col g12" style={{ margin: 0, padding: 0, listStyle: "none" }} aria-label="Messages">
      {messages.map((m) => {
        const mine = m.fromUserId === meUserId;
        return (
          <li key={m.id} className="row g10" style={{ alignItems: "flex-end", justifyContent: mine ? "flex-end" : "flex-start" }}>
            {!mine ? <span className="avatar" aria-hidden="true">{initiales(m.fromName)}</span> : null}
            <div className="col g4" style={{ maxWidth: "min(560px, 85%)", alignItems: mine ? "flex-end" : "flex-start" }}>
              <span className="xs faint">{mine ? "Vous" : m.fromName} · {depuis(m.createdAt)}</span>
              <div
                className="card card-tight small"
                style={mine ? { background: "var(--ink)", color: "var(--on-ink)", borderColor: "var(--ink)", whiteSpace: "pre-wrap" } : { whiteSpace: "pre-wrap" }}
              >
                {m.subject ? <span className="strong">{m.subject}</span> : null}
                {m.body}
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** Bloc complet : fil + zone de saisie. */
export async function MessagesPanel({ orgId, threadKey, meUserId, path, placeholder }: { orgId: string; threadKey: string; meUserId: string; path: string; placeholder?: string }) {
  const msgs = await getThread(orgId, threadKey);
  markThreadRead(orgId, threadKey, meUserId);
  return (
    <div className="col g16">
      <ThreadView messages={msgs} meUserId={meUserId} />
      <MessageComposer threadKey={threadKey} path={path} placeholder={placeholder} />
    </div>
  );
}

/** Nombre de messages non lus reçus sur un fil. */
export async function unreadCount(orgId: string, threadKey: string, meUserId: string): Promise<number> {
  const rows = await db.select({ id: message.id }).from(message).where(and(
    eq(message.organizationId, orgId), eq(message.threadKey, threadKey), isNull(message.readAt),
    or(isNull(message.fromUserId), ne(message.fromUserId, meUserId)),
  ));
  return rows.length;
}
