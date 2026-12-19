"use client";
import clsx from "clsx";
import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, Film, ImagePlus, Loader2, UploadCloud, X } from "lucide-react";
import { useRef, useState } from "react";
import { formatBytes } from "@/lib/format";

export interface MediaItem {
  key: string;
  previewUrl: string;
  mime: string;
  name: string;
  size: number;
  progress: number;
  status: "uploading" | "done" | "error";
  mediaId?: string;
  error?: string;
}

const ACCEPT = "image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime,video/webm";

export function MediaDropzone({
  items,
  onFiles,
  onRemove,
}: {
  items: MediaItem[];
  onFiles: (files: File[]) => void;
  onRemove: (key: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const depth = useRef(0);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    depth.current = 0;
    setOver(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length) onFiles(files);
  };

  const dragProps = {
    onDragEnter: (e: React.DragEvent) => {
      e.preventDefault();
      depth.current++;
      setOver(true);
    },
    onDragLeave: () => {
      depth.current = Math.max(0, depth.current - 1);
      if (depth.current === 0) setOver(false);
    },
    onDragOver: (e: React.DragEvent) => e.preventDefault(),
    onDrop: handleDrop,
  };

  return (
    <div {...dragProps}>
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        multiple
        hidden
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          if (files.length) onFiles(files);
          e.target.value = "";
        }}
      />
      {items.length === 0 ? (
        <button
          type="button"
          onClick={() => input.current?.click()}
          className={clsx(
            "group flex w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-12 text-center transition-all",
            over ? "scale-[1.01] border-accent bg-accent-soft" : "border-border-strong hover:border-accent/60 hover:bg-surface-2",
          )}
        >
          <motion.div
            animate={over ? { y: -4, scale: 1.08 } : { y: 0, scale: 1 }}
            className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-accent-soft text-accent"
          >
            <UploadCloud className="h-7 w-7" />
          </motion.div>
          <p className="text-[15px] font-medium">{over ? "Drop to upload" : "Drag & drop your image or video"}</p>
          <p className="mt-1 text-[13px] text-muted">
            or <span className="font-medium text-accent">browse files</span> · JPG, PNG, WebP, GIF, MP4, MOV
          </p>
        </button>
      ) : (
        <div className={clsx("rounded-2xl transition-all", over && "ring-2 ring-accent ring-offset-4 ring-offset-surface")}>
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
            <AnimatePresence initial={false}>
              {items.map((m, i) => (
                <motion.div
                  key={m.key}
                  layout
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  className="group relative aspect-square overflow-hidden rounded-xl border border-border bg-surface-2"
                >
                  {m.mime.startsWith("video/") ? (
                    <video src={m.previewUrl} className="h-full w-full object-cover" muted playsInline preload="metadata" />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={m.previewUrl} alt={m.name} className="h-full w-full object-cover" />
                  )}
                  {i === 0 && items.length > 1 && (
                    <span className="absolute left-2 top-2 rounded-md bg-black/60 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">Cover</span>
                  )}
                  {m.mime.startsWith("video/") && (
                    <span className="absolute bottom-2 left-2 flex items-center gap-1 rounded-md bg-black/60 px-1.5 py-0.5 text-[11px] text-white">
                      <Film className="h-3 w-3" /> {formatBytes(m.size)}
                    </span>
                  )}
                  {m.status === "uploading" && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/50 text-white backdrop-blur-[1px]">
                      <Loader2 className="h-5 w-5 animate-spin" />
                      <span className="text-xs font-medium tabular-nums">{m.progress}%</span>
                      <div className="absolute inset-x-0 bottom-0 h-1 bg-white/20">
                        <div className="h-full bg-white transition-all" style={{ width: `${m.progress}%` }} />
                      </div>
                    </div>
                  )}
                  {m.status === "error" && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-danger/85 p-2 text-center text-white">
                      <AlertCircle className="h-5 w-5" />
                      <span className="text-[11px] leading-tight">{m.error}</span>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => onRemove(m.key)}
                    className="absolute right-1.5 top-1.5 rounded-full bg-black/60 p-1 text-white opacity-100 transition hover:bg-black/80 sm:opacity-0 sm:group-hover:opacity-100"
                    aria-label={`Remove ${m.name}`}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </motion.div>
              ))}
            </AnimatePresence>
            <motion.button
              layout
              type="button"
              onClick={() => input.current?.click()}
              className="flex aspect-square flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-border-strong text-muted transition hover:border-accent/60 hover:bg-surface-2 hover:text-accent"
            >
              <ImagePlus className="h-5 w-5" />
              <span className="text-xs font-medium">Add more</span>
            </motion.button>
          </div>
        </div>
      )}
    </div>
  );
}
