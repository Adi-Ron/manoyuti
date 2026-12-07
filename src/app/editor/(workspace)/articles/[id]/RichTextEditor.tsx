"use client";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import ImageExtension from "@tiptap/extension-image";
import { useEffect, useRef, useState } from "react";
import { safeWebUrl, type RichNode } from "@/lib/journal-content";
const PrivateImage = ImageExtension.extend({
  renderHTML({ HTMLAttributes }) {
    const src = String(HTMLAttributes.src || "");
    const valid = /^\/api\/journal\/media\/[0-9a-f-]{36}$/i.test(src);
    return [
      "img",
      {
        ...HTMLAttributes,
        src: valid ? `${src}?preview=1` : "",
        alt: HTMLAttributes.alt || "",
      },
    ];
  },
});
export function RichTextEditor({
  value,
  onChange,
  disabled,
}: {
  value: RichNode;
  onChange: (value: RichNode) => void;
  disabled: boolean;
}) {
  const [link, setLink] = useState(""),
    [showLink, setShowLink] = useState(false),
    [message, setMessage] = useState(""),
    [uploading, setUploading] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        codeBlock: false,
        link: { openOnClick: false, autolink: false, linkOnPaste: false },
      }),
      PrivateImage,
    ],
    content: value as never,
    immediatelyRender: false,
    shouldRerenderOnTransaction: true,
    editable: !disabled,
    onUpdate: ({ editor }) => onChange(editor.getJSON() as RichNode),
    editorProps: {
      attributes: {
        class: "editor-rich-body",
        role: "textbox",
        "aria-label": "Article content",
        "aria-multiline": "true",
      },
    },
  });
  useEffect(() => {
    editor?.setEditable(!disabled);
  }, [editor, disabled]);
  if (!editor) return <p role="status">Opening the writing editor…</p>;
  const buttons = [
    [
      "Bold",
      () => editor.chain().focus().toggleBold().run(),
      editor.isActive("bold"),
    ],
    [
      "Italic",
      () => editor.chain().focus().toggleItalic().run(),
      editor.isActive("italic"),
    ],
    [
      "Heading 2",
      () => editor.chain().focus().toggleHeading({ level: 2 }).run(),
      editor.isActive("heading", { level: 2 }),
    ],
    [
      "Heading 3",
      () => editor.chain().focus().toggleHeading({ level: 3 }).run(),
      editor.isActive("heading", { level: 3 }),
    ],
    [
      "Bullet list",
      () => editor.chain().focus().toggleBulletList().run(),
      editor.isActive("bulletList"),
    ],
    [
      "Numbered list",
      () => editor.chain().focus().toggleOrderedList().run(),
      editor.isActive("orderedList"),
    ],
    [
      "Quote",
      () => editor.chain().focus().toggleBlockquote().run(),
      editor.isActive("blockquote"),
    ],
  ] as const;
  async function upload(file: File) {
    setUploading(true);
    setMessage("");
    try {
      const data = new FormData();
      data.set("file", file);
      const r = await fetch("/api/editor/media", {
          method: "POST",
          body: data,
        }),
        d = await r.json();
      if (!r.ok) throw new Error(d.error);
      const alt = window.prompt(
        "Describe this image for readers who cannot see it:",
        "",
      );
      if (alt === null) return;
      editor?.chain().focus().setImage({ src: d.url, alt }).run();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Image upload failed.");
    } finally {
      setUploading(false);
    }
  }
  return (
    <div className="editor-rich">
      <div
        className="editor-formatting"
        role="toolbar"
        aria-label="Article formatting"
      >
        {buttons.map(([label, run, active]) => (
          <button
            type="button"
            key={label}
            aria-pressed={active}
            disabled={disabled}
            onClick={() => run()}
          >
            {label}
          </button>
        ))}
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            setLink(editor.getAttributes("link").href || "");
            setShowLink((v) => !v);
          }}
        >
          Link
        </button>
        <button
          type="button"
          disabled={disabled || uploading}
          onClick={() => input.current?.click()}
        >
          {uploading ? "Uploading…" : "Image"}
        </button>
        <button
          type="button"
          aria-label="Undo"
          disabled={disabled || !editor.can().undo()}
          onClick={() => editor.chain().focus().undo().run()}
        >
          ↶
        </button>
        <button
          type="button"
          aria-label="Redo"
          disabled={disabled || !editor.can().redo()}
          onClick={() => editor.chain().focus().redo().run()}
        >
          ↷
        </button>
      </div>
      {showLink && (
        <div className="editor-link-control">
          <label>
            Web address
            <input
              type="url"
              value={link}
              onChange={(e) => setLink(e.target.value)}
            />
          </label>
          <button
            type="button"
            className="editor-text-button"
            onClick={() => {
              const href = safeWebUrl(link, true);
              if (!href) {
                setMessage("Use an HTTPS web address or a page on this site.");
                return;
              }
              editor
                .chain()
                .focus()
                .extendMarkRange("link")
                .setLink({ href })
                .run();
              setShowLink(false);
            }}
          >
            Apply link
          </button>
          <button
            type="button"
            className="editor-text-button"
            onClick={() => {
              editor.chain().focus().unsetLink().run();
              setShowLink(false);
            }}
          >
            Remove link
          </button>
        </div>
      )}
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) upload(file);
          e.target.value = "";
        }}
      />
      <EditorContent editor={editor} />
      {message && (
        <p role="alert" className="editor-error">
          {message}
        </p>
      )}
    </div>
  );
}
