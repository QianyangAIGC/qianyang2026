"use client";
import { Play } from "lucide-react";
import { Dialog } from "@/components/studio/controls";
import { SafeEmbed } from "@/components/studio/safe-embed";
import { showreelMode } from "./contracts";
import styles from "./brand.module.css";

export function Showreel({ assetId, source }: { assetId: string | null; source: string }) {
  return <Dialog title="品牌宣传片" description="工作室公开影片" wide
    trigger={<button type="button" className={styles.reel}><span><Play size={17} fill="currentColor" /></span>播放宣传片</button>}>
    {assetId ? <video className={styles.reelVideo} controls playsInline preload="metadata" aria-label="品牌宣传片" src={`/api/v1/assets/${assetId}`} />
      : source ? <SafeEmbed title="品牌宣传片" sourceUrl={source} mode={showreelMode(source)} /> : null}
  </Dialog>;
}
