import { requireSession } from "@/server/auth/session";
import { getCourseware } from "@/server/teacher/courseware";
import { AppError, errorResponse } from "@/server/errors";
import { serviceClient } from "@/server/supabase";

const MIME_EXTENSIONS = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
]);
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

function extensionOf(name: string) {
  return name.split(".").pop()?.toLowerCase() ?? "";
}

async function hasValidSignature(file: File, type: string) {
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (type === "image/png")
    return [137, 80, 78, 71, 13, 10, 26, 10].every((value, i) => bytes[i] === value);
  if (type === "image/jpeg") return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (type === "image/webp")
    return String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
      String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
  return false;
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const teacher = await requireSession("teacher");
    const { id } = await context.params;
    await getCourseware(teacher.authUserId, id);
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File))
      throw new AppError("INVALID_IMAGE", 400, "请选择图片文件");
    const extension = MIME_EXTENSIONS.get(file.type);
    const fileExtension = extensionOf(file.name);
    const extensionMatches =
      extension === fileExtension || (extension === "jpg" && fileExtension === "jpeg");
    if (!extension || !extensionMatches || file.size <= 0 || file.size > MAX_IMAGE_BYTES)
      throw new AppError(
        "INVALID_IMAGE",
        400,
        "仅支持不超过10MB且扩展名与类型一致的 JPG、JPEG、PNG 或 WebP 图片",
      );
    if (!(await hasValidSignature(file, file.type)))
      throw new AppError("INVALID_IMAGE_SIGNATURE", 400, "图片内容与文件类型不一致");
    const path = `${teacher.authUserId}/${id}/${crypto.randomUUID()}.${extension}`;
    const db = serviceClient();
    const { error } = await db.storage
      .from("courseware-assets")
      .upload(path, file, { contentType: file.type, upsert: false });
    if (error) {
      console.error(JSON.stringify({ level: "error", code: "STORAGE_UPLOAD_FAILED" }));
      throw new AppError(
        "STORAGE_UNAVAILABLE",
        503,
        error.message.toLowerCase().includes("bucket")
          ? "对象存储未配置，请联系管理员检查存储服务"
          : "对象存储暂时不可用，请稍后重试",
      );
    }
    const { data: signed, error: signError } = await db.storage
      .from("courseware-assets")
      .createSignedUrl(path, 60 * 60);
    if (signError)
      throw new AppError("IMAGE_READ_URL_FAILED", 500, "图片已上传，但暂时无法生成预览地址");
    return Response.json({ url: signed.signedUrl, path }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
