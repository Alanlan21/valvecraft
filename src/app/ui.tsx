/** Peças de interface reaproveitadas pelas telas. */
import { useId, type ButtonHTMLAttributes, type ReactNode } from "react";

/** Marca: as três válvulas (a do meio mais alta), do WIP de identidade. */
export function ValvesMark({ size = 32, className = "" }: { size?: number; className?: string }) {
  const id = useId();
  return (
    <svg viewBox="50 49 100 100" width={size} height={size} className={className} aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="100" y1="50" x2="100" y2="145" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#EDD07A" />
          <stop offset="35%" stopColor="#D4A44B" />
          <stop offset="70%" stopColor="#C49335" />
          <stop offset="100%" stopColor="#A67B25" />
        </linearGradient>
      </defs>
      {[0, 30, 60].map((dx, i) => {
        const top = i === 1 ? 56 : 70;
        return (
          <g key={dx} fill={`url(#${id})`}>
            <rect x={56 + dx} y={top} width="28" height="10" rx="3" />
            <rect x={66.5 + dx} y={top + 10} width="7" height={94 - top - 10} />
            <rect x={59 + dx} y="94" width="22" height="48" rx="2" />
          </g>
        );
      })}
    </svg>
  );
}

/** Nível como válvulas acesas (1 a 3). */
export function LevelValves({ level }: { level: 1 | 2 | 3 }) {
  return (
    <span className="inline-flex items-end gap-1" aria-label={`Nível ${level} de 3`}>
      {[1, 2, 3].map((n) => (
        <span
          key={n}
          className={`block w-2 rounded-sm ${n === 2 ? "h-4" : "h-3"} ${
            n <= level ? "bg-brass" : "bg-line"
          }`}
        />
      ))}
    </span>
  );
}

export function Toggle({
  label,
  hint,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <label htmlFor={id} className={`flex items-start justify-between gap-4 py-2 ${disabled ? "opacity-50" : "cursor-pointer"}`}>
      <span>
        <span className="block text-[15px] text-cream">{label}</span>
        {hint && <span className="mt-0.5 block text-[13px] leading-snug text-muted">{hint}</span>}
      </span>
      <span className="relative mt-0.5 shrink-0">
        <input
          id={id}
          type="checkbox"
          role="switch"
          className="peer sr-only"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span className="block h-6 w-11 rounded-full bg-line transition-colors peer-checked:bg-brass peer-focus-visible:outline-2 peer-focus-visible:outline-brass-bright" />
        <span className="absolute left-1 top-1 h-4 w-4 rounded-full bg-cream transition-transform peer-checked:translate-x-5" />
      </span>
    </label>
  );
}

export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled,
}: {
  label: string;
  value: T;
  options: ReadonlyArray<{ value: T; label: string }>;
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  return (
    <fieldset className={`py-2 ${disabled ? "opacity-50" : ""}`} disabled={disabled}>
      <legend className="mb-2 text-[15px] text-cream">{label}</legend>
      <div className="flex rounded-lg bg-lane p-1">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            onClick={() => onChange(option.value)}
            aria-pressed={value === option.value}
            className={`flex-1 rounded-md px-2 py-1.5 text-[13px] transition-colors ${
              value === option.value ? "bg-brass font-semibold text-night" : "text-muted hover:text-cream"
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex min-w-7 items-center justify-center rounded-md border border-line bg-lane px-1.5 py-0.5 text-[13px] font-semibold text-cream shadow-[0_2px_0_var(--color-line)]">
      {children}
    </kbd>
  );
}

/** Ação principal da tela: latão, com "degrau" de botão de verdade. */
export function PrimaryButton({ children, className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className={`rounded-lg bg-brass px-5 py-2.5 text-[15px] font-semibold text-night shadow-[0_3px_0_var(--color-brass-dim)] transition-transform hover:bg-brass-bright active:translate-y-0.5 disabled:opacity-60 ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

export function SecondaryButton({ children, className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className={`rounded-lg border border-line px-5 py-2.5 text-[15px] text-cream hover:bg-lane ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
