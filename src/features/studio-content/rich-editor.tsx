"use client";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import styles from "@/components/admin/workspace.module.css";
import { richDocument, type RichDocument } from "./blocks";
import projectStyles from "./block-editor.module.css";

const extensions = [StarterKit.configure({
  blockquote: false, bulletList: false, codeBlock: false, heading: false, horizontalRule: false,
  link: false, listItem: false, listKeymap: false, orderedList: false, trailingNode: false,
})];

export function RichEditor({ value, onChange }: { value: RichDocument; onChange: (value: RichDocument) => void }) {
  const editor = useEditor({
    extensions, content: value, immediatelyRender: false,
    editorProps: { attributes: { role: "textbox", "aria-label": "富文本内容", "aria-multiline": "true" } },
    onUpdate({ editor }) {
      const parsed = richDocument.safeParse(editor.getJSON());
      if (parsed.success) onChange(parsed.data);
      else editor.commands.setContent(value, { emitUpdate: false });
    },
  });
  const modes = useEditorState({ editor, selector: ({ editor }) => ({
    bold: editor?.isActive("bold") ?? false, italic: editor?.isActive("italic") ?? false, underline: editor?.isActive("underline") ?? false,
  }) });
  return <div className={projectStyles.richEditor}>
    <div className={styles.actions} role="group" aria-label="富文本格式">
      <button className={styles.button} type="button" aria-pressed={modes?.bold} onClick={() => editor?.chain().focus().toggleBold().run()}>粗体</button>
      <button className={styles.button} type="button" aria-pressed={modes?.italic} onClick={() => editor?.chain().focus().toggleItalic().run()}>斜体</button>
      <button className={styles.button} type="button" aria-pressed={modes?.underline} onClick={() => editor?.chain().focus().toggleUnderline().run()}>下划线</button>
    </div>
    <EditorContent editor={editor} className={projectStyles.richContent} />
  </div>;
}
