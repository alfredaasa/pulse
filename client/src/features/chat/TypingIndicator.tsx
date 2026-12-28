import type { PublicUser } from "@pulse/shared";

export function describeTyping(users: PublicUser[]): string {
  const names = users.map((u) => u.displayName);
  if (names.length === 0) return "";
  if (names.length === 1) return `${names[0]} is typing…`;
  if (names.length === 2) return `${names[0]} and ${names[1]} are typing…`;
  return "Several people are typing…";
}

export function TypingIndicator({ users }: { users: PublicUser[] }) {
  const text = describeTyping(users);
  return (
    <div className="typing" aria-live="polite">
      {text && (
        <>
          <span className="typing-dots" aria-hidden>
            <span />
            <span />
            <span />
          </span>
          {text}
        </>
      )}
    </div>
  );
}
