import { AlertTriangle, CheckCircle2, CircleDashed, Clock, Loader2, XCircle } from "lucide-react";
import type { PostStatus, TargetStatus } from "@/lib/types";
import { Badge } from "./ui";

const POST: Record<PostStatus, { label: string; tone: "neutral" | "accent" | "success" | "danger" | "warning" | "info"; icon: React.ReactNode }> = {
  draft: { label: "Draft", tone: "neutral", icon: <CircleDashed className="h-3.5 w-3.5" /> },
  scheduled: { label: "Scheduled", tone: "info", icon: <Clock className="h-3.5 w-3.5" /> },
  processing: { label: "Publishing", tone: "accent", icon: <Loader2 className="h-3.5 w-3.5 animate-spin" /> },
  published: { label: "Published", tone: "success", icon: <CheckCircle2 className="h-3.5 w-3.5" /> },
  partial: { label: "Partly failed", tone: "warning", icon: <AlertTriangle className="h-3.5 w-3.5" /> },
  failed: { label: "Failed", tone: "danger", icon: <XCircle className="h-3.5 w-3.5" /> },
};

export function PostStatusBadge({ status }: { status: PostStatus }) {
  const s = POST[status];
  return (
    <Badge tone={s.tone}>
      {s.icon}
      {s.label}
    </Badge>
  );
}

export function TargetStatusIcon({ status, className = "h-4 w-4" }: { status: TargetStatus; className?: string }) {
  switch (status) {
    case "published":
      return <CheckCircle2 className={`${className} text-success`} />;
    case "failed":
      return <XCircle className={`${className} text-danger`} />;
    case "processing":
      return <Loader2 className={`${className} animate-spin text-accent`} />;
    default:
      return <Clock className={`${className} text-subtle`} />;
  }
}

export const TARGET_LABEL: Record<TargetStatus, string> = {
  pending: "Waiting",
  processing: "Publishing…",
  published: "Published",
  failed: "Failed",
};

export const STATUS_DOT: Record<PostStatus, string> = {
  draft: "bg-subtle",
  scheduled: "bg-info",
  processing: "bg-accent",
  published: "bg-success",
  partial: "bg-warning",
  failed: "bg-danger",
};
