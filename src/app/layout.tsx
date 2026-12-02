import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "红喵 AIGC 教学平台",
  description: "课程、课件、课堂演示与班级学习平台",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="zh-CN" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
