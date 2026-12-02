import { requireSession } from "@/server/auth/session";
import { redirect } from "next/navigation";
import AdminConsole from "./admin-console";
async function getAdmin() {
  let user;
  try {
    user = await requireSession("admin", {
      allowPasswordChangeRequired: true,
    });
  } catch {
    redirect("/login");
  }
  if (user.mustChangePassword) redirect("/change-password");
  return user;
}
export default async function AdminPage() {
  const user = await getAdmin();
  return <AdminConsole displayName={user.displayName} />;
}
