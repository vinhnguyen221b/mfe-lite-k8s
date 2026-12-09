// routes.json as Kubernetes Gateway API objects, attached to the shared Gateway. Only a type import, so a plain Node
// script can run it. Validate the table first (validateRoutes in match.ts).
//
// A Gateway API PathPrefix matches whole path segments and the longest matching prefix wins, which is the contract
// match.ts implements. So the default zone's route is "/" and only catches what no other zone claims, and the cluster
// sends every path to the zone the dev gateway would. Static prefixes are longer than the zone prefixes they lie in,
// so their route wins for those paths and sends them to object storage instead.
import type { Routes } from "./match.ts";

/** Where things live in the cluster. Every zone gets a namespace of its own, named after it. */
export const CLUSTER = {
  gateway: { name: "mfe-lite", namespace: "mfe-gateway" },
  namespaceOf: (zone: string) => `mfe-${zone}`,
  /** Each zone's Service is named after the zone and listens on this port. */
  servicePort: 80,
  /**
   * Static files: a Service in front of an S3-compatible store, addressed path-style (/<bucket>/<key>). A file's key
   * is the path the browser asks for, without the leading "/".
   */
  staticFiles: { namespace: "mfe-static", service: "object-store", port: 80, bucket: "static" },
};

const GENERATED = `Generated from packages/routing/routes.json by "pnpm routes:k8s". Do not edit: change routes.json, run it
# again and commit both. A test fails when this file and routes.json disagree.`;

type Cluster = typeof CLUSTER;

const pathMatch = (prefix: string, indent: string) =>
  `${indent}- path:\n${indent}    type: PathPrefix\n${indent}    value: ${prefix}\n`;

function zonePrefixes(routes: Routes, zone: string): string[] {
  return zone === routes.defaultZone ? ["/"] : (routes.zones[zone].pathPrefixes ?? []);
}

function zoneRoute(routes: Routes, zone: string, cluster: Cluster, namespace: string, hostname?: string): string {
  const matches = zonePrefixes(routes, zone).map((prefix) => pathMatch(prefix, "        "));
  return `apiVersion: gateway.networking.k8s.io/v1
kind: HTTPRoute
metadata:
  name: ${zone}${namespace ? `\n  namespace: ${namespace}` : ""}
  labels:
    app.kubernetes.io/part-of: mfe-lite
spec:
  parentRefs:
    - name: ${cluster.gateway.name}
      namespace: ${cluster.gateway.namespace}
${hostname ? `  hostnames:\n    - ${hostname}\n` : ""}  rules:
    - matches:
${matches.join("")}      backendRefs:
        - name: ${zone}
          port: ${cluster.servicePort}
`;
}

/** The route for every static prefix: to the object store, the bucket's name put in front of the path. */
function staticFilesRoute(routes: Routes, cluster: Cluster): string | undefined {
  const { namespace, service, port, bucket } = cluster.staticFiles;
  const prefixes = Object.values(routes.zones).flatMap((config) => config.staticPrefixes ?? []);
  if (prefixes.length === 0) return undefined;
  const rules = prefixes.map(
    (prefix) => `    - matches:
${pathMatch(prefix, "        ")}      filters:
        - type: URLRewrite
          urlRewrite:
            path:
              type: ReplacePrefixMatch
              replacePrefixMatch: /${bucket}${prefix}
      backendRefs:
        - name: ${service}
          port: ${port}
`,
  );
  return `apiVersion: gateway.networking.k8s.io/v1
kind: HTTPRoute
metadata:
  name: static-files
  namespace: ${namespace}
  labels:
    app.kubernetes.io/part-of: mfe-lite
spec:
  parentRefs:
    - name: ${cluster.gateway.name}
      namespace: ${cluster.gateway.namespace}
  rules:
${rules.join("")}`;
}

/** The HTTPRoutes for every zone, each in its zone's namespace, then the one for static files: one YAML stream. */
export function httpRoutesYaml(routes: Routes, cluster = CLUSTER): string {
  const documents = Object.keys(routes.zones)
    .filter((zone) => zonePrefixes(routes, zone).length > 0)
    .map((zone) => zoneRoute(routes, zone, cluster, cluster.namespaceOf(zone)));
  const staticFiles = staticFilesRoute(routes, cluster);
  return `# ${GENERATED}\n${[...documents, ...(staticFiles ? [staticFiles] : [])].join("---\n")}`;
}

/**
 * A pull request's preview: the same zone routes for one hostname, in the preview's namespace (the Helm release's),
 * as a template of the chart deploy/charts/preview. Every path goes to the preview's own zones, static files too.
 */
export function previewRoutesTemplate(routes: Routes, cluster = CLUSTER): string {
  const documents = Object.keys(routes.zones)
    .filter((zone) => zonePrefixes(routes, zone).length > 0)
    .map((zone) => zoneRoute(routes, zone, cluster, "", "{{ .Values.hostname | quote }}"));
  return `# ${GENERATED}\n${documents.join("---\n")}`;
}
