// Playnes multiplayer relay.
//
// A "room" is a group of up to 4 players who share a code such as BLUE-TIGER-42. Each room is a
// Durable Object that holds the players' WebSockets. It does two small jobs:
//  1. Introductions: players' devices swap the messages they need to connect to each other
//     directly (WebRTC "offer", "answer" and network candidates). After that, flying data goes
//     device to device and never comes here.
//  2. A fallback: if two devices can't connect directly (some networks block it), they pass
//     their messages through here instead.
// Nothing is stored: when everyone has left, the room is gone.
//
// Messages (JSON text):
//   to the room:   {t:"signal", to, data}   {t:"relay", to?, data}   {t:"ping"}
//   from the room: {t:"welcome", id, host, peers:[{id,name}]}  {t:"join", id, name}
//                  {t:"leave", id}  {t:"host", id}  {t:"signal"|"relay", from, data}
//                  {t:"error", code: "taken"|"nobody"|"full"|"version"|"bad", need?}

import { DurableObject } from "cloudflare:workers";

interface Env {
  ROOMS: DurableObjectNamespace<Room>;
}

const MAX_PLAYERS = 4;
const MAX_MESSAGE = 16 * 1024;
const CODE = /^[A-Z]{2,8}-[A-Z]{2,8}-[0-9]{2}$/;
/** Pages allowed to connect: the published game, and local copies for testing. */
const ORIGINS = [/^https:\/\/wordnerd235\.github\.io$/, /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/];

interface Who {
  id: string;
  name: string;
  v: string;
  at: number;
  host: boolean;
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === "/" || url.pathname === "/health") return new Response("Playnes relay: ok\n", { headers: { "content-type": "text/plain" } });
    const m = url.pathname.match(/^\/room\/([A-Za-z0-9-]{1,40})$/);
    if (!m) return new Response("Not found", { status: 404 });
    if (req.headers.get("Upgrade") !== "websocket") return new Response("Expected a WebSocket", { status: 426 });
    const origin = req.headers.get("Origin");
    if (origin && !ORIGINS.some((o) => o.test(origin))) return new Response("Forbidden", { status: 403 });
    const code = m[1].toUpperCase();
    if (!CODE.test(code)) return new Response("Bad room code", { status: 400 });
    return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(req);
  },
} satisfies ExportedHandler<Env>;

export class Room extends DurableObject<Env> {
  /** Messages per socket in the current second (kept in memory; reset when the room sleeps). */
  private rate = new Map<WebSocket, { t: number; n: number }>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Keep-alive pings are answered without waking the room.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"t":"ping"}', '{"t":"pong"}'));
  }

  private who(ws: WebSocket): Who | null {
    try {
      return (ws.deserializeAttachment() as Who | null) ?? null;
    } catch {
      return null;
    }
  }

  private players(except?: WebSocket): { ws: WebSocket; who: Who }[] {
    const out: { ws: WebSocket; who: Who }[] = [];
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === except || ws.readyState !== WebSocket.OPEN) continue;
      const who = this.who(ws);
      if (who) out.push({ ws, who });
    }
    return out;
  }

  private send(ws: WebSocket, msg: unknown): void {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      /* gone */
    }
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const mode = url.searchParams.get("mode") === "host" ? "host" : "join";
    const name = (url.searchParams.get("name") ?? "").replace(/[^A-Za-z0-9 _.'-]/g, "").trim().slice(0, 16) || "Pilot";
    const v = (url.searchParams.get("v") ?? "").slice(0, 40);
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    const others = this.players();
    const fail = (code: string, extra: Record<string, unknown> = {}) => {
      server.accept();
      this.send(server, { t: "error", code, ...extra });
      server.close(4000, code);
      return new Response(null, { status: 101, webSocket: client });
    };
    const host = others.find((p) => p.who.host) ?? others[0];
    if (mode === "host" && others.length) return fail("taken");
    if (mode === "join" && !others.length) return fail("nobody");
    if (others.length >= MAX_PLAYERS) return fail("full");
    if (host && host.who.v && v && host.who.v !== v) return fail("version", { need: host.who.v });

    const who: Who = { id: crypto.randomUUID().slice(0, 8), name, v, at: Date.now(), host: !others.length };
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(who);
    this.send(server, { t: "welcome", id: who.id, host: who.host ? who.id : host!.who.id, peers: others.map((p) => ({ id: p.who.id, name: p.who.name })) });
    for (const p of others) this.send(p.ws, { t: "join", id: who.id, name });
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (typeof raw !== "string" || raw.length > MAX_MESSAGE) return;
    // At most 60 messages a second from one player (15 a second each to three others, plus a bit).
    const now = Date.now();
    const r = this.rate.get(ws) ?? { t: now, n: 0 };
    if (now - r.t >= 1000) {
      r.t = now;
      r.n = 0;
    }
    if (++r.n > 60) return;
    this.rate.set(ws, r);
    const who = this.who(ws);
    if (!who) return;
    let msg: { t?: unknown; to?: unknown; data?: unknown };
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (msg.t !== "signal" && msg.t !== "relay") return;
    const out = JSON.stringify({ t: msg.t, from: who.id, data: msg.data });
    for (const p of this.players(ws)) {
      if (msg.to !== undefined && p.who.id !== msg.to) continue;
      try {
        p.ws.send(out);
      } catch {
        /* gone */
      }
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    this.gone(ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    this.gone(ws);
  }

  private gone(ws: WebSocket): void {
    this.rate.delete(ws);
    const who = this.who(ws);
    try {
      ws.close(1000, "bye");
    } catch {
      /* already closed */
    }
    if (!who) return;
    const rest = this.players(ws);
    for (const p of rest) this.send(p.ws, { t: "leave", id: who.id });
    // The host left: the player who has been here longest takes over.
    if (who.host && rest.length && !rest.some((p) => p.who.host)) {
      const next = rest.sort((a, b) => a.who.at - b.who.at)[0];
      next.who.host = true;
      next.ws.serializeAttachment(next.who);
      for (const p of rest) this.send(p.ws, { t: "host", id: next.who.id });
    }
  }
}
