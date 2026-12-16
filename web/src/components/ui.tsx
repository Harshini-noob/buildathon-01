import type { ReactNode } from "react";
import { IconAlertTriangle, IconCheckCircle, IconInfo } from "./Icons";

export type BadgeTone = "red" | "amber" | "green" | "teal" | "navy" | "neutral";

export function Badge({ tone = "neutral", children, className = "" }: { tone?: BadgeTone; children: ReactNode; className?: string }) {
  const cls = tone === "neutral" ? "chip" : `chip ${tone}`;
  return <span className={className ? `${cls} ${className}` : cls}>{children}</span>;
}

export function ErrorAlert({ message, title }: { message: string; title?: string }) {
  return (
    <div className="alert error" role="alert">
      <IconAlertTriangle size={18} />
      <div>
        {title && <strong style={{ display: "block", marginBottom: 2 }}>{title}</strong>}
        <span>{message}</span>
      </div>
    </div>
  );
}

export function StatusAlert({
  tone = "success",
  message,
}: {
  tone?: "success" | "warn" | "info";
  message: string;
}) {
  const Icon = tone === "success" ? IconCheckCircle : tone === "warn" ? IconAlertTriangle : IconInfo;
  return (
    <div className={`alert ${tone}`} role="status">
      <Icon size={18} />
      <span>{message}</span>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <div className="empty-icon">{icon}</div>
      <div className="empty-title">{title}</div>
      {description && <div className="empty-desc">{description}</div>}
      {action && <div style={{ marginTop: 10 }}>{action}</div>}
    </div>
  );
}

export function Skeleton({ height = 16, width = "100%", style }: { height?: number; width?: number | string; style?: React.CSSProperties }) {
  return <div className="skeleton" style={{ height, width, ...style }} aria-hidden="true" />;
}
