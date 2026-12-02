import { requireSession } from "@/server/auth/session";
import { redirect } from "next/navigation";
import Dashboard from "./teacher-dashboard";
async function auth() {
  let user;
  try {
    user = await requireSession("teacher", {
      allowPasswordChangeRequired: true,
    });
  } catch {
    redirect("/login");
  }
  if (user.mustChangePassword) redirect("/change-password");
  return user;
}
export default async function Page() {
  const u = await auth();
  return <Dashboard displayName={u.displayName} />;
}
