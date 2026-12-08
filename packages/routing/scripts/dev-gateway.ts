// Dev gateway: one origin in front of every zone, routed by routes.json. It plays the part the cluster's gateway
// plays in production, the way the Vercel microfrontends proxy did before. Plain Node, no dependencies:
//   node scripts/dev-gateway.ts
// PORT (default 3024) is where it listens. ZONE_<NAME>_URL overrides a zone's upstream, e.g.
// ZONE_BLOG_URL=http://127.0.0.1:3101; otherwise each zone is http://127.0.0.1:<local> from routes.json.
import { readFileSync } from "node:fs";
import { createServer, request, type IncomingMessage } from "node:http";
import { createRouter, type Routes } from "../src/match.ts";

const routes: Routes = JSON.parse(readFileSync(new URL("../routes.json", import.meta.url), "utf8"));
const zoneFor = createRouter(routes);
const port = Number(process.env.PORT ?? 3024);

function upstream(zone: string): string {
  return process.env[`ZONE_${zone.toUpperCase()}_URL`] ?? `http://127.0.0.1:${routes.zones[zone].local}`;
}

function route(req: IncomingMessage) {
  const url = new URL(req.url ?? "/", "http://gateway.invalid");
  const zone = zoneFor(url.pathname);
  return { zone, target: new URL(`${url.pathname}${url.search}`, upstream(zone)) };
}

function forwardedHeaders(req: IncomingMessage) {
  return {
    ...req.headers,
    "x-forwarded-host": req.headers.host ?? `localhost:${port}`,
    "x-forwarded-proto": "http",
    "x-forwarded-for": req.socket.remoteAddress ?? "",
  };
}

const server = createServer((req, res) => {
  const { zone, target } = route(req);
  const proxied = request(target, { method: req.method, headers: forwardedHeaders(req) }, (up) => {
    res.writeHead(up.statusCode ?? 502, up.statusMessage, up.headers);
    up.pipe(res);
  });
  proxied.on("error", () => {
    if (!res.headersSent) res.writeHead(502, { "content-type": "text/plain; charset=utf-8" });
    res.end(`The ${zone} zone is not reachable at ${upstream(zone)}\n`);
  });
  req.pipe(proxied);
});

// WebSocket upgrades (the dev servers' hot reload) go to the same zone as any other request on that path.
server.on("upgrade", (req, socket, head) => {
  const { target } = route(req);
  const proxied = request(target, { method: req.method, headers: forwardedHeaders(req) });
  proxied.on("upgrade", (up, upSocket, upHead) => {
    const lines = [`HTTP/1.1 ${up.statusCode} ${up.statusMessage}`];
    for (let i = 0; i < up.rawHeaders.length; i += 2) lines.push(`${up.rawHeaders[i]}: ${up.rawHeaders[i + 1]}`);
    socket.write(`${lines.join("\r\n")}\r\n\r\n`);
    if (upHead.length) socket.write(upHead);
    if (head.length) upSocket.write(head);
    upSocket.pipe(socket).pipe(upSocket);
    upSocket.on("error", () => socket.destroy());
    socket.on("error", () => upSocket.destroy());
  });
  proxied.on("error", () => socket.destroy());
  proxied.end();
});

server.listen(port, () => {
  const zones = Object.keys(routes.zones).map((z) => `${z} -> ${upstream(z)}`);
  console.log(`dev gateway on http://localhost:${port} (${zones.join(", ")})`);
});

// Containers stop with SIGTERM, and Node running as PID 1 ignores it unless it is handled. Stop accepting
// connections, let the requests in flight finish, and exit within Docker's default 10 s grace period.
process.on("SIGTERM", () => {
  server.close(() => process.exit(0));
  server.closeIdleConnections();
  setTimeout(() => process.exit(0), 8_000).unref();
});
