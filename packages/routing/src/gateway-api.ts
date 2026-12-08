// routes.json as Kubernetes Gateway API objects: one HTTPRoute per zone, attached to the shared Gateway. Only a type
// import, so a plain Node script can run it. Validate the table first (validateRoutes in match.ts).
//
// A Gateway API PathPrefix matches whole path segments and the longest matching prefix wins, which is the contract
// match.ts implements. So the default zone's route is "/" and only catches what no other zone claims, and the cluster
// sends every path to the zone the dev gateway would.
import type { Routes } from "./match.ts";

/** Where things live in the cluster. Every zone gets a namespace of its own, named after it. */
export const CLUSTER = {
  gateway: { name: "mfe-lite", namespace: "mfe-gateway" },
  namespaceOf: (zone: string) => `mfe-${zone}`,
  /** Each zone's Service is named after the zone and listens on this port. */
  servicePort: 80,
};

const HEADER = `# Generated from packages/routing/routes.json by "pnpm routes:k8s". Do not edit: change routes.json, run it
# again and commit both. A test fails when this file and routes.json disagree.
`;

/** The HTTPRoutes for every zone, as one YAML stream. */
export function httpRoutesYaml(routes: Routes, cluster = CLUSTER): string {
  const documents = Object.entries(routes.zones).flatMap(([zone, config]) => {
    const prefixes = zone === routes.defaultZone ? ["/"] : (config.pathPrefixes ?? []);
    if (prefixes.length === 0) return [];
    const matches = prefixes.map((prefix) => `        - path:\n            type: PathPrefix\n            value: ${prefix}\n`);
    return [
      `apiVersion: gateway.networking.k8s.io/v1
kind: HTTPRoute
metadata:
  name: ${zone}
  namespace: ${cluster.namespaceOf(zone)}
  labels:
    app.kubernetes.io/part-of: mfe-lite
spec:
  parentRefs:
    - name: ${cluster.gateway.name}
      namespace: ${cluster.gateway.namespace}
  rules:
    - matches:
${matches.join("")}      backendRefs:
        - name: ${zone}
          port: ${cluster.servicePort}
`,
    ];
  });
  return HEADER + documents.join("---\n");
}
