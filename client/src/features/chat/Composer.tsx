import { type FormEvent, useEffect, useRef, useState } from "react";

const MAX_LENGTH = 2000;
const TYPING_IDLE_MS = 3000;

interface Props {
  roomName: string;
  disabled: boolean;
  onSend(body: string): Promise<void>;
  onTyping(isTyping: boolean): void;
}

export function Composer({ roomName, disabled, onSend, onTyping }: Props) {
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const typingRef = useRef(false);
  const idleTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const setTyping = (value: boolean) => {
    if (typingRef.current === value) return;
    typingRef.current = value;
    onTyping(value);
  };

  useEffect(
    () => () => {
      clearTimeout(idleTimer.current);
      if (typingRef.current) onTyping(false);
    },
    [onTyping],
  );

  function handleChange(value: string) {
    setBody(value);
    setError(null);
    clearTimeout(idleTimer.current);
    if (value.trim()) {
      setTyping(true);
      idleTimer.current = setTimeout(() => setTyping(false), TYPING_IDLE_MS);
    } else {
      setTyping(false);
    }
  }

  async function submit(event?: FormEvent) {
    event?.preventDefault();
    const text = body.trim();
    if (!text || sending) return;

    setSending(true);
    clearTimeout(idleTimer.current);
    typingRef.current = false; // the server clears typing when a message arrives
    try {
      await onSend(text);
      setBody("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Message not sent");
    } finally {
      setSending(false);
    }
  }

  const remaining = MAX_LENGTH - body.length;

  return (
    <form className="composer" onSubmit={submit}>
      <label htmlFor="composer-input" className="visually-hidden">
        Message #{roomName}
      </label>
      <textarea
        id="composer-input"
        className="textarea composer-input"
        placeholder={disabled ? "Reconnecting…" : `Message #${roomName}`}
        rows={1}
        maxLength={MAX_LENGTH}
        value={body}
        disabled={disabled}
        onChange={(e) => handleChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            void submit();
          }
        }}
      />
      <button type="submit" className="btn btn-primary" disabled={disabled || sending || !body.trim()}>
        Send
      </button>
      <div className="composer-footer">
        {error ? (
          <span className="error-text" role="alert">
            {error}
          </span>
        ) : (
          <span className="muted">Enter to send · Shift + Enter for a new line</span>
        )}
        {remaining < 200 && <span className={remaining < 0 ? "error-text" : "muted"}>{remaining}</span>}
      </div>
    </form>
  );
}
