// Health check for the container (compose healthcheck now, Kubernetes probes later). It answers from this process
// alone and never calls another zone, so a slow or missing zone cannot take this one out of rotation.
// Probes call it on the container's own port; through the gateway, /healthz belongs to the shell like any other path.
export const dynamic = "force-dynamic";

export function GET() {
  return Response.json(
    { status: "ok", zone: "shell", version: process.env.APP_VERSION ?? "dev" },
    { headers: { "cache-control": "no-store" } },
  );
}
