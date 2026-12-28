# Pulse

[![CI](https://github.com/alfredaasa/pulse/actions/workflows/ci.yml/badge.svg)](https://github.com/alfredaasa/pulse/actions/workflows/ci.yml)

Real-time chat with rooms, live presence, typing indicators, and unread counts. Built with React, Socket.io, Express, and SQLite.

## Features

- **Rooms:** everyone starts in `#general`. You can browse, join, create, and leave rooms.
- **Live messaging:** messages arrive instantly over WebSockets. You can edit and delete your own messages, and the change shows up for everyone at once.
- **Presence:** see who is in a room right now. Presence is counted per socket, so closing one of several tabs doesn't mark you as gone.
- **Typing indicators:** typing is sent at most once per typing burst, expires on its own, and clears as soon as the message is sent.
- **Unread counts:** each membership stores a read position. Sidebar badges update live for rooms you aren't looking at and clear when you open the room or return to the tab.
- **Infinite history:** cursor-based pagination loads older messages as you scroll up, and the view stays put while they load.
- **Resilience:** the composer pauses while disconnected, and room state resyncs after a reconnect.
- **Abuse limits:** a per-socket token bucket limits message rate, payload sizes are capped, and auth endpoints are rate-limited.
- **Responsive and themed:** the sidebar becomes a drawer on small screens, and light or dark mode follows the system.

## Tech stack

| Area   | Tools |
| ------ | ----- |
| Client | React 19, TypeScript, Vite, React Router, TanStack Query, socket.io-client |
| Server | Node.js, Express 5, Socket.io 4, Zod, jose (JWT) |
| Data   | SQLite through the built-in [`node:sqlite`](https://nodejs.org/api/sqlite.html) module, with versioned SQL migrations |
| Shared | `@pulse/shared`, a types-only package that defines the REST and Socket.io contract |
| Tests  | Vitest, Supertest, real Socket.io clients against a live server, Testing Library with a fake socket |
| CI     | GitHub Actions on Node 22, 24 and 26, plus a production build-and-boot check |

## Getting started

You need **Node.js 22.22 or newer**.

```bash
git clone https://github.com/alfredaasa/pulse.git
cd pulse
npm install
cp server/.env.example server/.env   # then set JWT_SECRET to a long random string

npm run dev:server   # API and WebSocket server on :4100
npm run dev:client   # Vite on :5174, proxying /api and /socket.io
```

Open <http://localhost:5174> in two browsers (or one normal window and one private window), sign up as two different users, and chat.

| Command             | What it does |
| ------------------- | ------------ |
| `npm test`          | Run the server and client test suites |
| `npm run typecheck` | Type-check all workspaces |
| `npm run build`     | Build the server (`server/dist`) and client (`client/dist`) |

## Architecture

```
pulse/
├── shared/   Types-only contract: models, REST payloads, Socket.io events
├── server/
│   └── src/
│       ├── routes/      REST: auth, rooms, message history
│       ├── modules/     Data access: users, rooms, messages (plain SQL)
│       └── realtime/    Socket.io server, presence tracker, rate limiter, event bus
└── client/
    └── src/
        ├── realtime/    Socket provider and hooks that sync events into the cache
        ├── features/chat/
        └── lib/         Pure helpers: cache patching, timeline grouping
```

**REST for state, sockets for events.** Room lists and history load over REST and are cached with TanStack Query. Socket events (`message:new`, `room:activity`, and so on) patch that cache in place through small pure functions in `client/src/lib/messages.ts`. The UI therefore has a single source of truth, and a reconnect only needs to invalidate the cache.

**A typed event contract.** `shared/src/index.ts` defines `ClientToServerEvents` and `ServerToClientEvents`, and both `Server<…>` and `Socket<…>` use them. A misspelled event name or a wrong payload fails type-checking on both sides. Because the package is types-only, nothing needs to be built or bundled.

**HTTP routes don't know about sockets.** When a REST handler changes membership, it emits a domain event on an `EventBus`. The realtime layer listens and fans the event out. That keeps routes testable with Supertest alone.

### Socket events

| Direction | Event | Purpose |
| --------- | ----- | ------- |
| client → server | `room:watch` / `room:unwatch` | Subscribe to a room (members only). The ack returns current presence |
| client → server | `message:send`, `message:edit`, `message:delete` | Acknowledged with `{ ok, data }` or `{ ok: false, error }` |
| client → server | `typing:set`, `room:read` | Typing state and read position |
| server → client | `message:new`, `message:updated`, `message:deleted` | Live changes for watched rooms |
| server → client | `presence:update`, `typing:update` | Who is here and who is typing |
| server → client | `room:activity` | Sent to every member, to drive unread badges |
| server → client | `room:member-joined`, `room:member-left` | Membership changes |

## Design notes

- **Stable pagination.** History pages use a `(created_at, id)` cursor with a row-value comparison, so messages that arrive while you scroll back never cause duplicates or gaps. Message timestamps are generated to be strictly increasing, which keeps ordering deterministic even within one millisecond.
- **Unread counts from a read position.** A single `last_read_at` per membership replaces per-message read receipts. The count is one indexed query, and it only moves forward (`MAX(last_read_at, ?)`), so out-of-order updates from several tabs can't move it back.
- **Leaving is enforced on the server.** When a user leaves a room, all of their sockets are removed from the room's channel, so other devices stop receiving its events right away.
- **Tests use real sockets.** Server tests start an HTTP server on a random port and connect real `socket.io-client` instances. They cover auth on the handshake, presence across multiple tabs, delivery, editing, rate limiting, and leaving a room. Client tests swap in a scriptable `FakeSocket` to drive the UI.

## License

[MIT](LICENSE)
