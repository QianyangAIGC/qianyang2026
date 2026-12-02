import type { Metadata } from "next";
import "@fontsource-variable/manrope";
import "@fontsource-variable/noto-sans-sc";
import "@/components/studio/tokens.css";

export const metadata: Metadata = {
  title: { default: "企业后台 · AIGC Studio", template: "%s · AIGC Studio" },
  robots: { index: false, follow: false },
};

export default function Layout({ children }: { children: React.ReactNode }) { return children; }
