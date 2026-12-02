import { z } from "zod";

const safeUrl = z
  .string()
  .url()
  .refine((value) => value.startsWith("https://"), "仅允许 HTTPS 链接");
const contentSchema = z.record(
  z.string(),
  z.union([z.string().max(20000), z.number(), z.boolean(), z.null()]),
);
export const elementSchema = z
  .object({
    id: z.string().uuid(),
    type: z.enum(["text", "image", "feishu", "prompt", "assignment"]),
    content: contentSchema,
    style: z
      .record(z.string(), z.union([z.string(), z.number(), z.boolean()]))
      .default({}),
    position: z.object({
      x: z.number().min(0).max(1600),
      y: z.number().min(0).max(900),
      width: z.number().min(16).max(1600),
      height: z.number().min(16).max(900),
    }),
    zIndex: z.number().int().min(0).max(1000),
  })
  .superRefine((element, ctx) => {
    if (
      (element.type === "image" ||
        element.type === "feishu" ||
        element.type === "assignment") &&
      typeof element.content.url === "string" &&
      element.content.url.length > 0
    ) {
      const result = safeUrl.safeParse(element.content.url);
      if (!result.success)
        ctx.addIssue({
          code: "custom",
          message: "链接必须使用 HTTPS",
          path: ["content", "url"],
        });
    }
  });
export const slideSchema = z.object({
  id: z.string().uuid(),
  sortOrder: z.number().int().min(0).max(199),
  background: z
    .record(z.string(), z.union([z.string(), z.number(), z.boolean()]))
    .default({}),
  notes: z.string().max(5000).default(""),
  elements: z.array(elementSchema).max(200),
});
export const coursewareDocumentSchema = z.object({
  title: z.string().min(1).max(200),
  canvas: z
    .object({
      width: z.literal(1600),
      height: z.literal(900),
      coordinateSpace: z.literal("logical"),
    })
    .optional(),
  theme: z.object({
    primaryColor: z.string().max(30).default("#dc2626"),
    backgroundColor: z.string().max(30).default("#ffffff"),
    fontFamily: z.string().max(100).default("system-ui"),
    canvasCoordinateSpace: z.literal("logical").optional(),
  }),
  slides: z.array(slideSchema).min(1).max(200),
});
export type CoursewareDocument = z.infer<typeof coursewareDocumentSchema>;
export type Slide = z.infer<typeof slideSchema>;
export type SlideElement = z.infer<typeof elementSchema>;
