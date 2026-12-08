// Writes deploy/platform/routes.yaml, the cluster's HTTPRoutes, from routes.json:  pnpm routes:k8s
import { readFileSync, writeFileSync } from "node:fs";
import { httpRoutesYaml } from "../src/gateway-api.ts";
import { validateRoutes, type Routes } from "../src/match.ts";

const routes: Routes = JSON.parse(readFileSync(new URL("../routes.json", import.meta.url), "utf8"));
validateRoutes(routes);
const target = new URL("../../../deploy/platform/routes.yaml", import.meta.url);
writeFileSync(target, httpRoutesYaml(routes));
console.log(`wrote ${target.pathname}`);
