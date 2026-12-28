import type { PublicUser } from "@pulse/shared";

const COLORS = ["#7c3aed", "#db2777", "#ea580c", "#0891b2", "#16a34a", "#4f46e5", "#ca8a04", "#dc2626"];

/** A stable color per user, derived from their id. */
export function colorFor(id: string): string {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return COLORS[Math.abs(hash) % COLORS.length];
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? (parts.at(-1)?.[0] ?? "") : "")).toUpperCase() || "?";
}

export function Avatar({ user, size = 36, online }: { user: PublicUser; size?: number; online?: boolean }) {
  return (
    <span
      className="avatar"
      style={{ width: size, height: size, background: colorFor(user.id), fontSize: size * 0.4 }}
      aria-hidden
    >
      {initials(user.displayName)}
      {online && <span className="avatar-online" />}
    </span>
  );
}
