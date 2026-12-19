/* Eatwise UI components */
import { cn } from '@/lib/utils';

/* Pill-shaped primary/outline button */
export function PillButton({
  children,
  variant = 'primary',
  className,
  ...props
}: {
  children: React.ReactNode;
  variant?: 'primary' | 'outline' | 'ghost';
  className?: string;
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      className={cn(
        'inline-flex items-center justify-center gap-2 radius-pill px-5 py-2.5 text-sm font-semibold transition-colors',
        variant === 'primary'
          ? 'bg-forest text-white shadow-soft hover:bg-[#2F7D4F]/90 active:scale-95'
          : variant === 'outline'
          ? 'border-2 border-forest text-forest bg-white hover:bg-[#2F7D4F]/5 active:scale-95'
          : 'text-forest bg-white/60 hover:bg-[#2F7D4F]/10 active:scale-95',
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

/* Nutrition chip — rounded, subtle fill */
export function Chip({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 radius-pill px-3 py-1.5 text-xs font-semibold bg-card border border-[#2F7D4F]/20 text-forest shadow-card',
        className,
      )}
    >
      {children}
    </span>
  );
}

/* Status dot — small colored indicator */
export function StatusDot({
  status = 'open',
  className,
}: { status?: 'open' | 'closed' | 'away'; className?: string }) {
  const color =
    status === 'open' ? 'bg-mint' : status === 'closed' ? 'bg-peach' : 'bg-muted';
  return (
    <span
      className={cn(`inline-flex size-2.5 ${color} radius-pill shadow-card`, className)}
      aria-label={status}
    />
  );
}

/* Calorie progress bar — weekly calorie progress */
export function ProgressBar({
  value = 65,
  label,
  className,
}: { value?: number; label?: string; className?: string }) {
  return (
    <div className={cn('w-full', className)}>
    <div className="flex items-baseline gap-2 mb-1.5">
      <span className="text-xs font-semibold text-muted">{label ?? 'Calorie progress'}</span>
      <span className="text-xs font-bold text-forest">{value}%</span>
    </div>
    <div className="h-3 radius-pill bg-[#2F7D4F]/12 overflow-hidden shadow-card inset">
      <div
        className="h-full bg-forest transition-all duration-700 ease-out"
        style={{ width: `${Math.min(100, Math.max(0, value))}%` }}
        role="progressbar"
        aria-valuenow={value}
        aria-valuemin={0}
        aria-valuemax={100}
      />
    </div>
    </div>
  );
}

/* Minimal map placeholder with a route line */
export function MapPlaceholder({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        'radius-xl bg-card border-2 border-[#2F7D4F]/20 shadow-card relative overflow-hidden aspect-video',
        className,
      )}
    >
      <svg
        className="absolute inset-0 w-full h-full text-forest/15"
        viewBox="0 0 400 225"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <defs>
          <marker
            id="arrow"
            markerWidth="8"
            markerHeight="8"
            refX="7"
            refY="4"
            orient="auto"
          >
            <path d="M0,0 L8,4 L0,8 Z" fill="currentColor" />
          </marker>
        </defs>
        <circle cx="70" cy="160" r="9" fill="var(--color-forest)" />
        <circle cx="330" cy="60" r="9" fill="var(--color-peach)" />
        <path
          d="M70,160 Q200,140 330,60"
          fill="none"
          stroke="var(--color-forest)"
          strokeWidth="4"
          strokeLinecap="round"
          marker-end="url(#arrow)"
        />
        <rect x="10" y="10" width="70" height="22" rx="11" fill="rgba(255,255,255,0.85)" />
        <text x="22" y="26" fontSize="10" fontFamily="Poppins" fontWeight="600" fill="#2F7D4F">
          Route
        </text>
      </svg>
      <div className="absolute bottom-4 right-4 flex items-center gap-2 bg-white/85 backdrop-blur px-3 py-1.5 radius-pill border border-[#2F7D4F]/20 shadow-card text-xs font-semibold text-forest">
        <span className="size-2 bg-mint radius-pill" /> 1.2 km • 5 min
      </div>
    </div>
  );
}

/* Recommended dish avatar row */
export function AvatarRow({
  items = [
    { name: 'Dal', color: 'bg-mint' },
    { name: 'Roti', color: 'bg-[#2F7D4F]/20' },
    { name: 'Salad', color: 'bg-mint' },
    { name: 'Paneer', color: 'bg-peach' },
  ],
}: { items?: Array<{ name: string; color: string }> } ) {
  return (
    <div className="flex items-center gap-2">
      {items.map((item, i) => (
        <div
          key={i}
          className={cn(
            'size-9 radius-pill flex shrink-0 items-center justify-center border-2 border-white shadow-card text-[10px] font-bold uppercase tracking-tighter',
            item.color === 'bg-mint' ? 'bg-mint text-white' : item.color === 'bg-peach' ? 'bg-peach text-white' : 'bg-white text-forest border-forest',
          )}
          title={item.name}
        >
          {item.name}
        </div>
      ))}
      <button className="size-9 radius-pill bg-white shadow-card border border-[#2F7D4F]/20 flex items-center justify-center text-forest hover:bg-[#A8D77E]/10 transition-colors">
        +
      </button>
    </div>
  );
}
