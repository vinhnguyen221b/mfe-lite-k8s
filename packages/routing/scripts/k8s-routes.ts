// Writes the cluster's routes from routes.json:  pnpm routes:k8s
//   deploy/platform/routes.yaml                  one HTTPRoute per zone, and one for static files
//   deploy/charts/preview/templates/routes.yaml  the same zone routes for a pull request's preview hostname
import { readFileSync, writeFileSync } from "node:fs";
import { httpRoutesYaml, previewRoutesTemplate } from "../src/gateway-api.ts";
import { validateRoutes, type Routes } from "../src/match.ts";

const routes: Routes = JSON.parse(readFileSync(new URL("../routes.json", import.meta.url), "utf8"));
validateRoutes(routes);
const outputs: [string, string][] = [
  ["../../../deploy/platform/routes.yaml", httpRoutesYaml(routes)],
  ["../../../deploy/charts/preview/templates/routes.yaml", previewRoutesTemplate(routes)],
];
for (const [path, text] of outputs) {
  const target = new URL(path, import.meta.url);
  writeFileSync(target, text);
  console.log(`wrote ${target.pathname}`);
}
