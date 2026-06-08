"use client";

import Editor from "react-simple-code-editor";
import Prism from "prismjs";
import "prismjs/themes/prism-tomorrow.css";

/**
 * Lightweight HTML code editor with syntax highlighting. Wraps
 * react-simple-code-editor + Prism (markup grammar ships in Prism core) so the
 * template HTML is readable and safe to edit instead of a raw <textarea>.
 */
export function CodeEditor({
  value,
  onChange,
  minHeight = "60vh",
}: {
  value: string;
  onChange: (next: string) => void;
  minHeight?: string;
}) {
  return (
    <div className="h-full overflow-auto" style={{ minHeight }}>
      <Editor
        value={value}
        onValueChange={onChange}
        highlight={(code) => Prism.highlight(code, Prism.languages.markup, "markup")}
        padding={12}
        spellCheck={false}
        textareaClassName="ce-code-textarea outline-none"
        style={{
          fontFamily:
            "ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace",
          fontSize: 12,
          lineHeight: 1.6,
          minHeight,
          color: "#e6e6e6",
        }}
      />
    </div>
  );
}
