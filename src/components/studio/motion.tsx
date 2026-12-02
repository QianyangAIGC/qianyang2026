"use client";

import { useRef, type ReactNode } from "react";
import { motion, useScroll, useTransform } from "motion/react";
import styles from "./studio.module.css";

export function GentleParallax({ children }: { children: ReactNode }) {
  const target = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target, offset: ["start end", "end start"] });
  const y = useTransform(scrollYProgress, [0, 1], [-12, 12]);
  return <div ref={target} className={styles.parallax}><motion.div style={{ y }}>{children}</motion.div></div>;
}
