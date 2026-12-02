"use client";
import { useId, useRef, useState } from "react";
import ui from "@/components/admin/workspace.module.css";
import { blockLabels, BlockEditor, newBlock, newBlockKinds } from "./block-editors";
import type { ContentBlock } from "./blocks";
import styles from "./block-editor.module.css";

export type BlockItem = { key: string; block: ContentBlock; collapsed?: boolean };

export function ordered(items: BlockItem[]) {
  return items.map((item, position) => ({ ...item.block, position }));
}

export function BlockList({ items, setItems, label = "作品区块" }: { items: BlockItem[]; setItems: (items: BlockItem[]) => void; label?: string }) {
  const headingId = useId();
  const [kind, setKind] = useState<typeof newBlockKinds[number]>("rich_text");
  const [dropTarget, setDropTarget] = useState("");
  const dragKey = useRef("");
  function move(from: number, to: number) {
    if (from < 0 || to < 0 || to >= items.length || from === to) return;
    const next = [...items];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    setItems(next);
  }
  return <section className={styles.section} aria-labelledby={headingId}>
    <h2 id={headingId}>内容区块</h2>
    <div className={ui.actions}>
      <label>区块类型 <select className={ui.select} value={kind}
        onChange={(event) => setKind(event.target.value as typeof kind)}>
        {newBlockKinds.map((entry) => <option key={entry} value={entry}>{blockLabels[entry]}</option>)}
      </select></label>
      <button type="button" className={ui.button} disabled={items.length >= 100}
        onClick={() => setItems([...items, { key: crypto.randomUUID(), block: newBlock(kind) }])}>添加区块</button>
    </div>
    <ol className={styles.list} aria-label={label}>{items.map((item, index) => <li key={item.key}
      className={styles.item} data-drop={dropTarget === item.key} data-kind={item.block.kind}
      onDragOver={(event) => {
        if (dragKey.current && dragKey.current !== item.key) {
          event.preventDefault();
          event.dataTransfer.dropEffect = "move";
          setDropTarget(item.key);
        }
      }}
      onDrop={(event) => {
        if (!dragKey.current) return;
        event.preventDefault();
        const dragged = event.dataTransfer.getData("application/x-studio-block") || dragKey.current;
        move(items.findIndex((entry) => entry.key === dragged), index);
        dragKey.current = "";
        setDropTarget("");
      }}>
      <div className={styles.itemHead}>
        <div className={ui.actions}>
          <button draggable type="button" className={`${ui.button} ${styles.handle}`} title="拖动排序"
            onDragStart={(event) => {
              dragKey.current = item.key;
              event.dataTransfer.effectAllowed = "move";
              event.dataTransfer.setData("application/x-studio-block", item.key);
              event.dataTransfer.setData("text/plain", blockLabels[item.block.kind]);
            }}
            onDragEnd={() => { dragKey.current = ""; setDropTarget(""); }}>↕</button>
          <strong>{index + 1}. {blockLabels[item.block.kind]}</strong>
        </div>
        <div className={ui.actions}>
          <button className={ui.button} type="button" aria-expanded={!item.collapsed}
            onClick={() => setItems(items.map((entry) => entry.key === item.key ? { ...entry, collapsed: !entry.collapsed } : entry))}>
            {item.collapsed ? "展开" : "折叠"}
          </button>
          <button className={ui.button} type="button" aria-label="上移区块" disabled={index === 0} onClick={() => move(index, index - 1)}>↑</button>
          <button className={ui.button} type="button" aria-label="下移区块" disabled={index === items.length - 1} onClick={() => move(index, index + 1)}>↓</button>
          <button className={ui.button} type="button" disabled={items.length >= 100} onClick={() =>
            setItems([...items.slice(0, index + 1), { key: crypto.randomUUID(), block: structuredClone(item.block) }, ...items.slice(index + 1)])}>复制</button>
          <button className={ui.button} type="button" data-kind="danger"
            onClick={() => setItems(items.filter((entry) => entry.key !== item.key))}>移除区块</button>
        </div>
      </div>
      {!item.collapsed && <div className={styles.itemBody}><BlockEditor block={item.block}
        onChange={(block) => setItems(items.map((entry) => entry.key === item.key ? { ...entry, block } : entry))} /></div>}
    </li>)}</ol>
  </section>;
}
