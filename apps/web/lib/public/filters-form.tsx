"use client";
import Form from "next/form";
import type { ReactNode } from "react";

/** Formulaire GET qui se soumet à chaque changement (filtres du catalogue). */
export function AutoSubmitForm({ action, children, className, style, ariaLabel }: { action: string; children: ReactNode; className?: string; style?: React.CSSProperties; ariaLabel?: string }) {
  return (
    <Form
      action={action}
      className={className}
      style={style}
      aria-label={ariaLabel}
      scroll={false}
      onChange={(e) => {
        const t = e.target as HTMLElement;
        if (t instanceof HTMLInputElement && t.type === "search") return;
        e.currentTarget.requestSubmit();
      }}
    >
      {children}
    </Form>
  );
}
