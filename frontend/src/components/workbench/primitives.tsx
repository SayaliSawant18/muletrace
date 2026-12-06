import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Small colored status chip used across the workbench. */
export function Chip({
  color,
  children,
  solid = false,
  className,
  testId,
}: {
  color: string;
  children: ReactNode;
  solid?: boolean;
  className?: string;
  testId?: string;
}) {
  const style: CSSProperties = solid
    ? { background: color, color: "#090E1A", borderColor: color }
    : { color, borderColor: `${color}55`, background: `${color}14` };
  return (
    <span
      data-testid={testId}
      style={style}
      className={cn(
        "inline-flex items-center gap-1 rounded-[4px] border px-1.5 py-px font-mono text-[10px] font-semibold tracking-wide uppercase whitespace-nowrap",
        className,
      )}
    >
      {children}
    </span>
  );
}

export function PanelTitle({ icon, title, right }: { icon: ReactNode; title: string; right?: ReactNode }) {
  return (
    <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-line px-3">
      <div className="flex min-w-0 items-center gap-2 text-[11px] font-semibold tracking-[0.14em] whitespace-nowrap text-mute uppercase">
        {icon}
        <span className="truncate">{title}</span>
      </div>
      <div className="flex shrink-0 items-center whitespace-nowrap">{right}</div>
    </div>
  );
}

export function MuleTraceMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <path d="M16 2.5 4.5 7v8.2c0 7 4.9 12.3 11.5 14.3 6.6-2 11.5-7.3 11.5-14.3V7L16 2.5Z" fill="#10182B" stroke="#3B82F6" strokeWidth="1.6" />
      <path d="M10.5 19.5 16 11l5.5 8.5M10.5 19.5h11" fill="none" stroke="#8A99B5" strokeWidth="1.2" />
      <circle cx="16" cy="11" r="2.3" fill="#EF4444" />
      <circle cx="10.5" cy="19.5" r="1.9" fill="#F59E0B" />
      <circle cx="21.5" cy="19.5" r="1.9" fill="#3B82F6" />
    </svg>
  );
}
