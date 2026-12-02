import { connection } from "next/server";
import type { ReactNode } from "react";
import { BrandFrame } from "@/features/brand/public-shell";
import styles from "@/features/brand/brand.module.css";
import { readWebsite } from "@/server/studio/brand-public";

export default async function ProjectLayout({ children }: { children: ReactNode }) {
  await connection();
  return <BrandFrame site={await readWebsite()} current="/projects" mainClass={styles.secondary}>{children}</BrandFrame>;
}
