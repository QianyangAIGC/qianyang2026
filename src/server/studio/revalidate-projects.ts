import "server-only";
import { revalidatePath } from "next/cache";

export function revalidateProjectPages() {
  revalidatePath("/");
  revalidatePath("/projects");
  revalidatePath("/projects/[slug]", "page");
}
