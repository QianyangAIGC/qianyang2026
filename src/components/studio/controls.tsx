"use client";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import { useId, type InputHTMLAttributes, type ReactNode } from "react";
import { IconButton, StudioIcon, classes } from "./primitives";
import styles from "./studio.module.css";

export function CategoryTabs({ options, value, onChange }: {
  options: readonly { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
}) {
  return <div role="group" aria-label="分类筛选" className={styles.tabs}>
    {options.map((option) => <button key={option.value} type="button" aria-pressed={value === option.value} onClick={() => onChange(option.value)}>{option.label}</button>)}
  </div>;
}

export function SearchBox({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (value: string) => void; placeholder?: string }) {
  const id = useId();
  return <div className={styles.search}>
    <label htmlFor={id} className={styles.srOnly}>{label}</label>
    <StudioIcon name="search" size={18} />
    <input type="search" id={id} placeholder={placeholder} value={value} onChange={(event) => onChange(event.target.value)} />
    {value && <IconButton icon="close" label="清除搜索" onClick={() => onChange("")} />}
  </div>;
}

export function Dialog({ trigger, title, description, children, open, onOpenChange, wide }: {
  trigger?: ReactNode;
  title: string;
  description: string;
  children?: ReactNode;
  open?: boolean;
  wide?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  return <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
    {trigger && <DialogPrimitive.Trigger asChild>{trigger}</DialogPrimitive.Trigger>}
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className={classes("studio-theme", styles.overlay)} />
      <DialogPrimitive.Content className={classes("studio-theme", styles.dialog, wide ? styles.wideDialog : undefined)}>
        <div className={styles.dialogHeader}>
          <DialogPrimitive.Title>{title}</DialogPrimitive.Title>
          <DialogPrimitive.Close aria-label="关闭弹窗" className={classes(styles.action, styles.outline, styles.iconButton)}><StudioIcon name="close" /></DialogPrimitive.Close>
        </div>
        <DialogPrimitive.Description>{description}</DialogPrimitive.Description>
        {children}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  </DialogPrimitive.Root>;
}

export function FormField({ label, help, error, id, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string; help?: string; error?: string }) {
  const fallbackId = useId();
  const fieldId = id ?? fallbackId;
  const describedBy = [help && `${fieldId}-help`, error && `${fieldId}-error`, props["aria-describedby"]].filter(Boolean).join(" ");
  return <div className={styles.field}>
    <label htmlFor={fieldId}>{label}{props.required && <span>（必填）</span>}</label>
    <input {...props} id={fieldId} aria-invalid={error ? true : props["aria-invalid"]} aria-describedby={describedBy || undefined} />
    {help && <p id={`${fieldId}-help`}>{help}</p>}
    {error && <p id={`${fieldId}-error`} className={styles.fieldError}>{error}</p>}
  </div>;
}
