import { z } from "zod";
import { projectFields } from "@/features/admin/contracts";

export const publicProjectQuery = z.object({
  category: projectFields.shape.slug.optional(),
  featured: z.literal("1").optional().transform((value) => Boolean(value)),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  q: z.string().trim().max(100).default(""),
});
