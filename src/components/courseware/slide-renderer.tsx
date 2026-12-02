"use client";

import Image from "next/image";
import { useState } from "react";
import { copyText } from "@/features/browser/copy-text";
import { safeHttpsUrl } from "@/features/browser/safe-url";
import type { CoursewareDocument, Slide, SlideElement } from "@/features/courseware/types";
import { positionToPercent } from "@/features/courseware/coordinates";

function ResourceLink({ element }: { element: SlideElement }) {
  const href = safeHttpsUrl(String(element.content.url ?? ""));
  if (!href) {
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-100 p-4 text-slate-500">
        📎 {String(element.content.title ?? "飞书资料")}（链接未配置或格式无效）
      </div>
    );
  }
  return (
    <a
      className="block break-words rounded-xl border border-blue-200 bg-blue-50 p-4 text-blue-800"
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      referrerPolicy="no-referrer"
    >
      📎 {String(element.content.title ?? "飞书资料")}
    </a>
  );
}

export function ElementContent({
  element,
  interactive,
  copiedId,
  onCopy,
}: {
  element: SlideElement;
  interactive: boolean;
  copiedId: string | null;
  onCopy: (element: SlideElement) => void;
}) {
  if (element.type === "text") {
    return <div className="whitespace-pre-wrap break-words">{String(element.content.text ?? "")}</div>;
  }
  if (element.type === "image") {
    const url = safeHttpsUrl(String(element.content.url ?? ""));
    return url ? (
      <div className="relative h-full min-h-32 w-full">
        <Image src={url} alt={String(element.content.alt ?? "")} fill unoptimized className="object-contain" />
      </div>
    ) : null;
  }
  if (element.type === "feishu") return <ResourceLink element={element} />;
  if (element.type === "prompt") {
    const copied = copiedId === element.id;
    return (
      <div className="rounded-xl border border-blue-200 bg-blue-50 p-4">
        <strong>{String(element.content.title ?? "提示词")}</strong>
        <pre
          className="mt-2 select-text whitespace-pre-wrap break-words font-sans text-sm"
          style={{ WebkitUserSelect: "text", userSelect: "text", touchAction: "pan-y" }}
        >
          {String(element.content.text ?? "")}
        </pre>
        {interactive && (
          <button
            type="button"
            onClick={() => onCopy(element)}
            className="mt-3 rounded-lg bg-[var(--courseware-primary)] px-3 py-2 text-sm font-medium text-white"
          >
            {copied ? "已复制" : "一键复制提示词"}
          </button>
        )}
      </div>
    );
  }
  if (element.type === "assignment") {
    const href = safeHttpsUrl(String(element.content.url ?? ""));
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
        <strong>作业：{String(element.content.title ?? "")}</strong>
        <p className="mt-2 whitespace-pre-wrap break-words text-sm">
          {String(element.content.description ?? "")}
        </p>
        {href && (
          <a href={href} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" className="mt-2 inline-block text-blue-700 underline">
            提交入口
          </a>
        )}
      </div>
    );
  }
  return null;
}

export function SlideRenderer({
  slide,
  theme,
  interactive = false,
  mobileReadable = false,
}: {
  slide: Slide;
  theme?: CoursewareDocument["theme"];
  interactive?: boolean;
  mobileReadable?: boolean;
}) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  async function handleCopy(element: SlideElement) {
    const successful = await copyText(String(element.content.text ?? ""));
    setCopiedId(successful ? element.id : `failed:${element.id}`);
    if (successful) window.setTimeout(() => setCopiedId(null), 1800);
  }

  const style = {
    backgroundColor: String(slide.background.color ?? theme?.backgroundColor ?? "#fff"),
    fontFamily: theme?.fontFamily,
    containerType: "inline-size",
    ["--courseware-primary" as string]: theme?.primaryColor ?? "#7c3aed",
  };

  return (
    <>
      <div className={`${mobileReadable ? "hidden sm:block" : "block"} relative aspect-video w-full overflow-hidden rounded-xl bg-white text-slate-900 shadow-xl`} style={style}>
        {slide.elements.map((element) => (
          <div
            key={element.id}
            className="absolute overflow-auto break-words"
            style={{
              ...positionToPercent(element.position),
              zIndex: element.zIndex,
              color: String(element.style.color ?? "inherit"),
              fontSize: `${Number(element.style.fontSize ?? 20) / 16}cqw`,
              fontWeight: String(element.style.fontWeight ?? 400) as React.CSSProperties["fontWeight"],
            }}
          >
            <ElementContent element={element} interactive={interactive} copiedId={copiedId} onCopy={handleCopy} />
            {copiedId === `failed:${element.id}` && (
              <p className="mt-2 text-xs text-red-700" aria-live="polite">自动复制失败，请长按上方文字复制。</p>
            )}
          </div>
        ))}
      </div>

      {mobileReadable && (
        <div className="space-y-3 overflow-hidden rounded-xl bg-white p-4 text-slate-900 shadow-xl sm:hidden" style={style}>
          {slide.elements.length ? (
            slide.elements.map((element) => (
              <section key={element.id} className="min-w-0 overflow-hidden break-words">
                <ElementContent element={element} interactive={interactive} copiedId={copiedId} onCopy={handleCopy} />
                {copiedId === `failed:${element.id}` && (
                  <p className="mt-2 text-sm text-red-700" aria-live="polite">自动复制失败，请长按上方文字复制。</p>
                )}
              </section>
            ))
          ) : (
            <p className="py-10 text-center text-sm text-slate-500">本页暂无内容</p>
          )}
        </div>
      )}
    </>
  );
}
