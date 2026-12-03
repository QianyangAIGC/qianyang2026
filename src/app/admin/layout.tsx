import { readBrandName } from "@/server/studio/brand-public";
import type { Metadata } from "next";
import "@fontsource-variable/manrope";
import "@fontsource-variable/noto-sans-sc";
import "@/components/studio/tokens.css";

export async function generateMetadata(): Promise<Metadata> {
  const brand = await readBrandName();
  return { title: { default: `企业后台 · ${brand}`, template: `%s · ${brand}` }, robots: { index: false, follow: false } };
}

export default function Layout({ children }: { children: React.ReactNode }) { return children; }
