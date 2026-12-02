export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;

const extensionType = new Map([
  ["png", "image/png"],
  ["jpg", "image/jpeg"],
  ["jpeg", "image/jpeg"],
  ["webp", "image/webp"],
]);

export function validateImageFile(file: Pick<File, "name" | "type" | "size">) {
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  const expectedType = extensionType.get(extension);
  if (!expectedType || !IMAGE_TYPES.includes(file.type as (typeof IMAGE_TYPES)[number]))
    return "仅支持 PNG、JPG、JPEG 或 WebP 图片";
  if (expectedType !== file.type) return "文件扩展名与图片类型不一致";
  if (file.size <= 0) return "图片文件为空";
  if (file.size > MAX_IMAGE_BYTES) return "图片不能超过 10MB";
  return null;
}

export function uploadImageWithProgress(
  url: string,
  file: File,
  onProgress: (percent: number) => void,
) {
  return new Promise<{ url: string; path: string }>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", url);
    request.upload.onprogress = (event) => {
      if (event.lengthComputable)
        onProgress(Math.round((event.loaded / event.total) * 100));
    };
    request.onerror = () => reject(new Error("网络异常，请检查连接后重试"));
    request.onload = () => {
      let body: { url?: string; path?: string; error?: { message?: string; requestId?: string } } = {};
      try {
        body = JSON.parse(request.responseText);
      } catch {
        reject(new Error("上传服务返回了无法识别的响应"));
        return;
      }
      if (request.status < 200 || request.status >= 300 || !body.url || !body.path) {
        const suffix = body.error?.requestId ? `（错误编号：${body.error.requestId}）` : "";
        reject(new Error(`${body.error?.message ?? "图片上传失败"}${suffix}`));
        return;
      }
      resolve({ url: body.url, path: body.path });
    };
    const form = new FormData();
    form.set("file", file);
    request.send(form);
  });
}
