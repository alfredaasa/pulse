import type { Message } from "@pulse/shared";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useAuth } from "../../auth/AuthContext";
import { Avatar } from "../../components/Avatar";
import { buildTimeline } from "../../lib/messages";

interface Props {
  messages: Message[];
  hasOlder: boolean;
  loadingOlder: boolean;
  onLoadOlder(): void;
  onEdit(message: Message, body: string): Promise<void>;
  onDelete(message: Message): void;
}

const timeFormat = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });

/**
 * Renders the conversation. Sticks to the bottom as new messages arrive (unless
 * the reader has scrolled up) and keeps the viewport steady when older history
 * is prepended above.
 */
export function MessageList({ messages, hasOlder, loadingOlder, onLoadOlder, onEdit, onDelete }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const prevScrollHeight = useRef(0);
  const prevFirstId = useRef<string | undefined>(undefined);

  // Preserve position when older messages are added at the top; otherwise follow new ones.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const firstId = messages[0]?.id;
    if (prevFirstId.current && firstId !== prevFirstId.current && !stickToBottom.current) {
      el.scrollTop += el.scrollHeight - prevScrollHeight.current;
    } else if (stickToBottom.current) {
      el.scrollTop = el.scrollHeight;
    }
    prevFirstId.current = firstId;
    prevScrollHeight.current = el.scrollHeight;
  }, [messages]);

  // Load older history when the top sentinel scrolls into view.
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || !hasOlder || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => entry.isIntersecting && !loadingOlder && onLoadOlder(),
      { root: scrollRef.current, rootMargin: "200px 0px 0px 0px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasOlder, loadingOlder, onLoadOlder]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  };

  const timeline = buildTimeline(messages);

  return (
    <div ref={scrollRef} className="message-scroll" onScroll={handleScroll}>
      <div ref={sentinelRef} />
      {hasOlder ? (
        <div className="history-edge">
          <button type="button" className="btn btn-sm" onClick={onLoadOlder} disabled={loadingOlder}>
            {loadingOlder ? "Loading…" : "Load older messages"}
          </button>
        </div>
      ) : (
        messages.length > 0 && <p className="history-edge muted">This is the beginning of the room.</p>
      )}

      {messages.length === 0 && (
        <div className="empty-room">
          <p className="empty-room-title">No messages yet</p>
          <p className="muted">Say hello 👋</p>
        </div>
      )}

      <ol className="timeline" aria-label="Messages" aria-live="polite">
        {timeline.map((item) =>
          item.type === "day" ? (
            <li key={item.key} className="day-divider">
              <span>{item.label}</span>
            </li>
          ) : (
            <MessageItem
              key={item.key}
              message={item.message}
              showHeader={item.showHeader}
              onEdit={onEdit}
              onDelete={onDelete}
            />
          ),
        )}
      </ol>
    </div>
  );
}

function MessageItem({
  message,
  showHeader,
  onEdit,
  onDelete,
}: {
  message: Message;
  showHeader: boolean;
  onEdit: Props["onEdit"];
  onDelete: Props["onDelete"];
}) {
  const { user } = useAuth();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.body);
  const [error, setError] = useState<string | null>(null);
  const isMine = user?.id === message.author.id;
  const time = timeFormat.format(new Date(message.createdAt));

  async function save() {
    const body = draft.trim();
    if (!body || body === message.body) return setEditing(false);
    try {
      await onEdit(message, body);
      setEditing(false);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
    }
  }

  return (
    <li className={`message ${showHeader ? "has-header" : ""}`} aria-label={`${message.author.displayName} at ${time}`}>
      <div className="message-gutter">
        {showHeader ? <Avatar user={message.author} /> : <span className="message-hover-time">{time}</span>}
      </div>
      <div className="message-content">
        {showHeader && (
          <div className="message-meta">
            <strong>{message.author.displayName}</strong>
            <time dateTime={message.createdAt} className="muted">
              {time}
            </time>
          </div>
        )}

        {editing ? (
          <div className="message-edit">
            <textarea
              className="textarea"
              aria-label="Edit message"
              value={draft}
              autoFocus
              rows={2}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void save();
                }
                if (e.key === "Escape") {
                  setDraft(message.body);
                  setEditing(false);
                }
              }}
            />
            <p className="muted message-edit-hint">Enter to save · Esc to cancel</p>
            {error && <p className="error-text">{error}</p>}
          </div>
        ) : (
          <p className="message-body">
            {message.body}
            {message.editedAt && <span className="muted edited"> (edited)</span>}
          </p>
        )}
      </div>

      {isMine && !editing && (
        <div className="message-actions">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(true)}>
            Edit
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => window.confirm("Delete this message?") && onDelete(message)}
          >
            Delete
          </button>
        </div>
      )}
    </li>
  );
}
