import { ChevronDown, type LucideIcon } from "lucide-react";
import type { ButtonHTMLAttributes, ReactNode } from "react";

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    // Wraps only on phones; from sm up the actions stay on the right and the text wraps instead.
    <header className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4 sm:flex-nowrap">
      <div className="min-w-0 flex-1">
        <h1 className="text-[28px] leading-tight font-semibold tracking-tight">{title}</h1>
        {/* A capped line length keeps a long subtitle readable. */}
        {subtitle && <p className="mt-1 max-w-3xl text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-3">{actions}</div>}
    </header>
  );
}

export function Card({
  title,
  subtitle,
  actions,
  children,
  className = "",
}: {
  title?: ReactNode;
  /** A short summary under the title, such as a count. */
  subtitle?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-xl border border-line bg-surface ${className}`}>
      {title && (
        // A fixed minimum height keeps side-by-side cards aligned whether or not a header holds a button.
        <header className="flex min-h-15 items-center justify-between gap-4 border-b border-line px-5 py-2.5">
          <div className="min-w-0">
            <h2 className="font-semibold">{title}</h2>
            {subtitle && <div className="mt-0.5">{subtitle}</div>}
          </div>
          {actions}
        </header>
      )}
      {children}
    </section>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  children,
  action,
}: {
  icon: LucideIcon;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-well text-muted">
        <Icon className="h-6 w-6" strokeWidth={1.75} />
      </div>
      <h3 className="mt-4 font-semibold">{title}</h3>
      {children && <p className="mt-1 text-muted">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

type ButtonVariant = "primary" | "secondary" | "danger";

const BUTTON_STYLES: Record<ButtonVariant, string> = {
  primary: "bg-ink text-white hover:bg-ink/90",
  secondary: "border border-line-strong bg-surface text-ink hover:bg-well",
  danger: "border border-red-200 bg-surface text-red-700 hover:bg-red-50",
};

export function Button({
  variant = "secondary",
  icon: Icon,
  children,
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; icon?: LucideIcon }) {
  return (
    <button
      type="button"
      {...props}
      className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${BUTTON_STYLES[variant]} ${className}`}
    >
      {Icon && <Icon className="h-4 w-4" />}
      {children}
    </button>
  );
}

/** A native select styled like the theme's dropdowns. */
export function Select({
  icon: Icon,
  label,
  value,
  options,
  onChange,
}: {
  icon?: LucideIcon;
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
}) {
  return (
    <div className="relative inline-flex items-center">
      {Icon && <Icon className="pointer-events-none absolute left-3 h-4 w-4 text-muted" />}
      <select
        aria-label={label}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        className={`appearance-none rounded-lg border border-line-strong bg-surface py-2 pr-9 text-sm font-medium shadow-xs hover:bg-well focus:bg-white focus:outline-none active:bg-white ${
          Icon ? "pl-9" : "pl-3"
        }`}
      >
        {options.map((option) => (
          // Options inherit the select's cream background otherwise.
          <option key={option} value={option} className="bg-white">
            {option}
          </option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 h-4 w-4 text-muted" />
    </div>
  );
}

/**
 * A quiet strip for secondary information. The recessed "well" tone sets it apart from
 * the white panels without competing with them; text on it uses muted, not subtle,
 * which is too faint on this background.
 */
export const WELL_BOX = "rounded-xl bg-well px-6 py-3.5";

/** Label/value pairs in a well box, e.g. what a run or an extraction was made with. */
export function Facts({
  facts,
  className = "",
}: {
  facts: { label: string; value: string }[];
  className?: string;
}) {
  return (
    <dl className={`flex flex-wrap gap-x-8 gap-y-3 ${WELL_BOX} ${className}`}>
      {facts.map(({ label, value }) => (
        <div key={label}>
          <dt className="text-xs text-muted">{label}</dt>
          <dd className="mt-0.5 text-sm font-medium tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Spinner({ children = "Loading…" }: { children?: ReactNode }) {
  return <p className="text-sm text-muted">{children}</p>;
}
