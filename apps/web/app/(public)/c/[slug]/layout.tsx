import type { Metadata } from "next";
import type { ReactNode } from "react";
import { getCentre } from "@/lib/public/catalog";

/** Favicon du catalogue public : logo carré du centre, sinon son logo, sinon celui de trame. */
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const centre = await getCentre(slug);
  const icon = centre?.tenant.iconUrl ?? centre?.org.logo ?? null;
  return icon ? { icons: { icon, apple: icon } } : {};
}

export default function CentreLayout({ children }: { children: ReactNode }) {
  return children;
}
