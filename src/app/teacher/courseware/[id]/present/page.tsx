import { requireSession } from "@/server/auth/session";
import { redirect } from "next/navigation";
import Presentation from "./presentation";
async function auth() {
  try {
    return await requireSession("teacher");
  } catch {
    redirect("/login");
  }
}
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await auth();
  return <Presentation id={(await params).id} />;
}
