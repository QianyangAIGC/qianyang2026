import { adminJson, adminRequest } from "@/features/admin/http";
import type { AssetRow, UploadTicket } from "./contracts";

const path = "/api/v1/admin/assets";

function sendPart(url: string, body: Blob, signal: AbortSignal, progress: (bytes: number) => void) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) { reject(new Error("上传已取消。")); return; }
    const xhr = new XMLHttpRequest();
    const abort = () => xhr.abort();
    xhr.open("PUT", url);
    xhr.timeout = 80_000;
    xhr.setRequestHeader("Content-Type", "application/octet-stream");
    xhr.upload.onprogress = (event) => progress(event.loaded);
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else {
        let message = "分片上传失败，请重试。";
        try { message = JSON.parse(xhr.responseText).error?.message ?? message; } catch { /* Generic upstream error. */ }
        reject(new Error(message));
      }
    };
    xhr.onerror = xhr.ontimeout = () => reject(new Error("网络中断，已提交的分片可继续使用。"));
    xhr.onabort = () => reject(new Error("上传已取消。"));
    xhr.onloadend = () => signal.removeEventListener("abort", abort);
    signal.addEventListener("abort", abort, { once: true });
    xhr.send(body);
  });
}

export async function uploadAssetFile(file: File, uploadToken: string, signal: AbortSignal, progress: (percent: number) => void,
  authorizedArchive = false) {
  const ticket = await adminRequest<UploadTicket>(path, {
    ...adminJson("POST", { fileName: file.name, size: file.size, uploadToken, authorizedArchive }), signal,
  });
  if (!ticket.ready) {
    for (let start = 0, number = 1; start < file.size; start += ticket.partBytes, number++) {
      const chunk = file.slice(start, start + ticket.partBytes);
      const report = (bytes: number) => progress(Math.min(99, Math.floor((start + bytes) / file.size * 100)));
      if (!ticket.uploadedParts.includes(number)) {
        await sendPart(`${path}/${ticket.id}/parts/${number}`, chunk, signal, report);
      }
      report(chunk.size);
    }
  }
  return adminRequest<AssetRow>(`${path}/${ticket.id}/complete`, { method: "POST", signal });
}
