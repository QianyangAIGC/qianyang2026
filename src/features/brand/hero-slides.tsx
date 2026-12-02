"use client";

import Image from "next/image";
import { useState, type ReactNode } from "react";
import styles from "./brand.module.css";

export function HeroSlides({ images, children }: { images: string[]; children: ReactNode }) {
  const [index, setIndex] = useState(0);
  if (!images.length) return children;
  return <div aria-label="首页主视觉轮播">
    {index === 0 ? children : <Image alt={`首页轮播图 ${index + 1}`} src={`/api/v1/assets/${images[index - 1]}`}
      width={1400} height={1050} unoptimized />}
    <div className={styles.slideControls}>
      <button type="button" aria-label="上一张主视觉" onClick={() => setIndex((index + images.length) % (images.length + 1))}>←</button>
      <span aria-live="polite">{index + 1} / {images.length + 1}</span>
      <button type="button" aria-label="下一张主视觉" onClick={() => setIndex((index + 1) % (images.length + 1))}>→</button>
    </div>
  </div>;
}
