import Link from "next/link";
import Image from "next/image";
import type { ComponentPropsWithRef, ReactNode } from "react";
import { resolveStudioIconName, studioIcons, type StudioIconName } from "@/lib/studio-icons";
import styles from "./studio.module.css";

type ClassValue = string | undefined | false;
export function classes(...names: ClassValue[]) { return names.filter(Boolean).join(" "); }

export function StudioIcon({ name, size = 20 }: { name: StudioIconName; size?: number }) {
  const Icon = studioIcons[resolveStudioIconName(name)];
  return <Icon aria-hidden="true" size={size} strokeWidth={1.65} />;
}

type ButtonProps = ComponentPropsWithRef<"button"> & { href?: never };
type LinkProps = { href: string; children: ReactNode; className?: string; "aria-label"?: string };

function Action({ variant, props }: { variant: string; props: ButtonProps | LinkProps }) {
  if (props.href !== undefined) {
    const { href, className, ...rest } = props;
    return <Link href={href} className={classes(styles.action, variant, className)} {...rest} />;
  }
  const { className, type = "button", ...rest } = props;
  return <button type={type} className={classes(styles.action, variant, className)} {...rest} />;
}

export function PrimaryButton(props: ButtonProps | LinkProps) { return <Action variant={styles.primary} props={props} />; }
export function OutlineButton(props: ButtonProps | LinkProps) { return <Action variant={styles.outline} props={props} />; }
export function IconButton({ icon, label, className, type = "button", ...rest }: ComponentPropsWithRef<"button"> & { icon: StudioIconName; label: string }) {
  return <button type={type} aria-label={label} className={classes(styles.action, styles.outline, styles.iconButton, className)} {...rest}><StudioIcon name={icon} /></button>;
}

type NavItem = { href: string; label: string; current?: boolean; icon?: StudioIconName };
function Brand({ href, name = "AIGC Studio", logo }: { href: string; name?: string; logo?: string }) {
  return <Link href={href} className={styles.brand}>{logo
    ? <Image src={logo} alt="" className={styles.brandLogo} width={28} height={28} unoptimized />
    : <span aria-hidden className={styles.brandMark} />}{name}</Link>;
}

export function Header({ links = [], navigation, home, action, name, logo, className }: {
  links?: readonly NavItem[]; navigation?: ReactNode; home: string; action?: ReactNode; name?: string; logo?: string; className?: string;
}) {
  return (
    <header className={classes(styles.header, className)}>
      <Brand href={home} name={name} logo={logo} />
      {navigation ?? <nav aria-label="主导航" className={styles.nav}>{links.map(({ href, label, current, icon }, index) =>
        <Link key={`${href}-${index}`} aria-current={current ? "location" : undefined} href={href}>
          {icon && <StudioIcon name={icon} size={14} />}{label}
        </Link>)}</nav>}
      <div className={styles.headerAction}>{action}</div>
    </header>
  );
}

export function Footer({ links, home, label, name, logo, contact }: {
  links: readonly NavItem[]; home: string; label: string; name?: string; logo?: string; contact?: ReactNode;
}) {
  return <footer className={styles.footer}>
    <div><Brand href={home} name={name} logo={logo} /><p>{label}</p></div>
    <nav aria-label="页脚导航" className={styles.nav}>{links.map(({ href, label }, index) => <Link key={`${href}-${index}`} href={href}>{label}</Link>)}</nav>
    {contact ?? <Link href="#top" className={styles.topLink}>返回顶部 <StudioIcon name="arrowUpRight" size={16} /></Link>}
  </footer>;
}

export function SectionHeading({ title, eyebrow, description }: { title: string; eyebrow?: string; description?: string }) {
  return <div className={styles.heading}>
    <div>{eyebrow && <p className={styles.eyebrow}>{eyebrow}</p>}<h2>{title}</h2></div>
    {description && <p className={styles.sectionDescription}>{description}</p>}
  </div>;
}

export function MediaFrame({ children, caption, ratio = "wide" }: { children: ReactNode; caption?: string; ratio?: "wide" | "landscape" | "square" }) {
  return <figure className={styles.figure}><div className={classes(styles.media, styles[ratio])}>{children}</div>{caption && <figcaption>{caption}</figcaption>}</figure>;
}

export function ProjectCard({ title, category, media, href }: { title: string; category: string; media: ReactNode; href: string }) {
  return <article className={styles.project}><Link href={href} className={styles.projectLink}>
    <MediaFrame>{media}</MediaFrame>
    <div className={styles.projectInfo}>
      <div><h3>{title}</h3><p>{category}</p></div>
      <span className={classes(styles.action, styles.outline, styles.iconButton)}><StudioIcon name="arrowUpRight" size={18} /></span>
    </div>
  </Link></article>;
}

export function FeatureCard({ title, description, icon, href }: { title: string; description: string; icon: StudioIconName; href: string }) {
  return <Link href={href} className={styles.feature}>
    <span className={styles.featureIcon}><StudioIcon name={icon} /></span>
    <div><h3>{title}</h3><p>{description}</p></div><StudioIcon name="arrowUpRight" size={17} />
  </Link>;
}

export function LoadingSkeleton({ label = "正在加载示例" }: { label?: string }) {
  return <div className={styles.state} role="status" aria-busy="true"><p>{label}</p><div className={styles.skeleton} aria-hidden="true"><i /><i /><i /></div></div>;
}

export function EmptyState({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return <div className={styles.state}><StudioIcon name="box" /><h3>{title}</h3><p>{description}</p>{action}</div>;
}

export function ErrorState({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return <div className={classes(styles.state, styles.error)}><div role="alert"><StudioIcon name="error" /><h3>{title}</h3><p>{description}</p></div>{action}</div>;
}
