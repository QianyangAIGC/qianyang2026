import "server-only";
import { randomUUID } from "node:crypto";
import { ZodError } from "zod";
import { AppError } from "@/server/errors";
import { ContentError } from "@/server/studio/project-content";

const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

export function adminOk(data: unknown, status = 200) {
  return Response.json({ data }, { status, headers });
}

export function adminFailure(error: unknown) {
  let code = "UNAVAILABLE";
  let message = "后台服务暂不可用，请稍后重试。";
  let status = 503;
  if (error instanceof AppError) {
    ({ code, message, status } = error);
  } else if (error instanceof SyntaxError || error instanceof ZodError) {
    code = "INVALID_INPUT"; status = 422; message = "输入格式无效，请检查表单。";
  } else if (error instanceof ContentError) {
    code = error.code;
    status = code === "NOT_FOUND" ? 404 : code === "INVALID_ASSET" || code === "INVALID_CATEGORY" || code === "PUBLIC_AUTHORIZATION_REQUIRED" ? 422 : 409;
    message = {
      NOT_FOUND: "作品不存在或已删除。",
      INVALID_ASSET: "请检查素材类型和入库状态。发布时封面、图片、视频和模型必须设为公开。",
      INVALID_CATEGORY: "所选分类已不存在，请重新选择。",
      PUBLIC_AUTHORIZATION_REQUIRED: "发布前请确认作品已获得公开展示授权。",
      INVALID_STATE: "当前作品状态不允许此操作，请先隐藏已发布作品。",
      VERSION_CONFLICT: "作品版本已更新，请刷新后重试。",
    }[error.code];
  } else if (error instanceof Error && error.cause instanceof Error && "code" in error.cause && error.cause.code === "23505") {
    code = "DUPLICATE"; status = 409; message = "作品链接标识已被使用。";
  }
  const extra = status === 429 ? { "Retry-After": "600" } : {};
  return Response.json({ error: { code, message, requestId: randomUUID() } }, {
    status, headers: { ...headers, ...extra } as Record<string, string>,
  });
}

export async function readAdminJson(request: Request, maximumBytes = 32_768) {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw new AppError("INVALID_CONTENT_TYPE", 415, "只接受 JSON 请求");
  }
  const reader = request.body?.getReader();
  if (!reader) throw new SyntaxError("Missing body");
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let received = 0;
  let input = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      received += value.byteLength;
      if (received > maximumBytes) {
        await reader.cancel().catch(() => {});
        throw new AppError("BODY_TOO_LARGE", 413, "请求内容太长");
      }
      input += decoder.decode(value, { stream: true });
    }
    return JSON.parse(input + decoder.decode()) as unknown;
  } catch (error) {
    if (error instanceof TypeError) throw new SyntaxError("Invalid UTF-8");
    throw error;
  } finally { reader.releaseLock(); }
}
