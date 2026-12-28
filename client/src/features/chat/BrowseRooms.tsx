import { type FormEvent, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { errorMessage } from "../../api/client";
import { useAllRooms, useCreateRoom, useJoinRoom } from "../../api/rooms";

/** A dialog for discovering rooms to join or creating a new one. */
export function BrowseRooms({ onClose }: { onClose(): void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const navigate = useNavigate();
  const { data: rooms, isPending } = useAllRooms(true);
  const joinRoom = useJoinRoom();
  const createRoom = useCreateRoom();
  const [name, setName] = useState("");

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || dialog.open) return;
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
  }, []);

  const go = (roomId: string) => {
    onClose();
    navigate(`/rooms/${roomId}`);
  };

  function handleCreate(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) return;
    createRoom.mutate({ name: name.trim() }, { onSuccess: (room) => go(room.id) });
  }

  return (
    <dialog
      ref={dialogRef}
      className="modal"
      aria-labelledby="browse-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => e.target === dialogRef.current && onClose()}
    >
      <div className="modal-body">
        <header className="modal-header">
          <h2 id="browse-title">Rooms</h2>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </header>

        <form className="create-room" onSubmit={handleCreate}>
          <label htmlFor="room-name" className="visually-hidden">
            New room name
          </label>
          <input
            id="room-name"
            className="input"
            placeholder="Create a room, e.g. Design reviews"
            value={name}
            maxLength={40}
            onChange={(e) => setName(e.target.value)}
          />
          <button type="submit" className="btn btn-primary" disabled={createRoom.isPending || name.trim().length < 2}>
            Create
          </button>
        </form>
        {createRoom.isError && <p className="error-text">{errorMessage(createRoom.error)}</p>}

        {isPending ? (
          <p className="muted">Loading rooms…</p>
        ) : (
          <ul className="browse-list">
            {rooms?.map((room) => (
              <li key={room.id}>
                <div>
                  <strong>#{room.slug}</strong>
                  <span className="muted">
                    {" "}
                    · {room.memberCount} member{room.memberCount === 1 ? "" : "s"}
                  </span>
                  {room.description && <p className="muted browse-desc">{room.description}</p>}
                </div>
                {room.isMember ? (
                  <button type="button" className="btn btn-sm" onClick={() => go(room.id)}>
                    Open
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    disabled={joinRoom.isPending}
                    onClick={() => joinRoom.mutate(room.id, { onSuccess: () => go(room.id) })}
                  >
                    Join
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </dialog>
  );
}
