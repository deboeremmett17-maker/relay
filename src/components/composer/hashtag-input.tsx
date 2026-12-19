"use client";
import { AnimatePresence, motion } from "framer-motion";
import { Hash, X } from "lucide-react";
import { useState } from "react";

function normalize(raw: string) {
  return raw
    .split(/[\s,]+/)
    .map((t) => t.replace(/^#+/, "").replace(/[^\p{L}\p{N}_]/gu, ""))
    .filter(Boolean);
}

export function HashtagInput({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [draft, setDraft] = useState("");

  const add = (raw: string) => {
    const tags = normalize(raw);
    if (!tags.length) return;
    const lower = new Set(value.map((v) => v.toLowerCase()));
    onChange([...value, ...tags.filter((t) => !lower.has(t.toLowerCase()) && lower.add(t.toLowerCase()))]);
    setDraft("");
  };

  return (
    <div className="flex min-h-[46px] flex-wrap items-center gap-1.5 rounded-xl border border-border bg-surface px-2.5 py-2 transition focus-within:border-accent focus-within:ring-4 focus-within:ring-accent/15">
      <Hash className="ml-1 h-4 w-4 shrink-0 text-subtle" />
      <AnimatePresence initial={false}>
        {value.map((tag) => (
          <motion.span
            key={tag}
            layout
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.8 }}
            className="inline-flex items-center gap-1 rounded-lg bg-accent-soft py-1 pl-2 pr-1 text-[13px] font-medium text-accent"
          >
            #{tag}
            <button type="button" onClick={() => onChange(value.filter((t) => t !== tag))} className="rounded p-0.5 hover:bg-accent/15" aria-label={`Remove #${tag}`}>
              <X className="h-3 w-3" />
            </button>
          </motion.span>
        ))}
      </AnimatePresence>
      <input
        value={draft}
        onChange={(e) => {
          const v = e.target.value;
          if (/[\s,]$/.test(v)) add(v);
          else setDraft(v);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            add(draft);
          } else if (e.key === "Backspace" && !draft && value.length) {
            onChange(value.slice(0, -1));
          }
        }}
        onBlur={() => add(draft)}
        onPaste={(e) => {
          const text = e.clipboardData.getData("text");
          if (/[\s,]/.test(text)) {
            e.preventDefault();
            add(draft + text);
          }
        }}
        placeholder={value.length ? "" : "Add hashtags — press Enter or space"}
        className="min-w-[90px] flex-1 bg-transparent px-1 py-1 text-sm outline-none placeholder:text-subtle"
        aria-label="Hashtags"
      />
    </div>
  );
}
