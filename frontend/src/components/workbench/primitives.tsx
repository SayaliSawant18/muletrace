import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Small quiet status chip (used sparingly: blocked rows, freeze targets). */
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
    ? { background: `${color}26`, color, boxShadow: `inset 0 0 0 1px ${color}59` }
    : { color, boxShadow: `inset 0 0 0 1px ${color}33`, background: `${color}10` };
  return (
    <span
      data-testid={testId}
      style={style}
      className={cn("inline-flex items-center gap-1 rounded-[5px] px-1.5 py-px text-[10.5px] font-semibold whitespace-nowrap", className)}
    >
      {children}
    </span>
  );
}

/** Colored dot + sentence-case label; the calm alternative to stacked pill badges. */
export function StatusDot({ color, label, testId, className }: { color: string; label: string; testId?: string; className?: string }) {
  return (
    <span data-testid={testId} className={cn("inline-flex items-center gap-1.5 text-[11px] font-medium whitespace-nowrap", className)} style={{ color }}>
      <span className="size-1.5 shrink-0 rounded-full" style={{ background: color, boxShadow: `0 0 0 3px ${color}1f` }} />
      {label}
    </span>
  );
}

export function PanelTitle({ icon, title, right, className }: { icon?: ReactNode; title: string; right?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex h-10 shrink-0 items-center justify-between gap-2 border-b border-line px-4", className)}>
      <div className="flex min-w-0 items-center gap-2 text-xs font-medium whitespace-nowrap text-mute">
        {icon && <span className="text-faint">{icon}</span>}
        <span className="truncate">{title}</span>
      </div>
      <div className="flex shrink-0 items-center whitespace-nowrap">{right}</div>
    </div>
  );
}

/** Section label inside a panel: sentence case, compact, legible. */
export function SectionLabel({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-2 flex items-center justify-between gap-2">
      <span className="text-xs font-medium text-mute">{children}</span>
      {right}
    </div>
  );
}

export function MuleTraceMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <defs>
        <linearGradient id="mt-shield" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#1B2A47" />
          <stop offset="100%" stopColor="#0C1220" />
        </linearGradient>
      </defs>
      <path d="M16 2.5 4.5 7v8.2c0 7 4.9 12.3 11.5 14.3 6.6-2 11.5-7.3 11.5-14.3V7L16 2.5Z" fill="url(#mt-shield)" stroke="rgba(255,255,255,0.22)" strokeWidth="1.2" />
      <path d="M10.5 19.5 16 11l5.5 8.5M10.5 19.5h11" fill="none" stroke="rgba(241,245,249,0.45)" strokeWidth="1.1" strokeLinejoin="round" />
      <circle cx="16" cy="11" r="2.4" fill="#F43F5E" />
      <circle cx="10.5" cy="19.5" r="1.9" fill="#F59E0B" />
      <circle cx="21.5" cy="19.5" r="1.9" fill="#38BDF8" />
    </svg>
  );
}
