import routes from "../routes.json";
import { createRouter, type Routes } from "./match";

export { createRouter, underPrefix, validateRoutes, type Routes, type ZoneConfig } from "./match";

/** The one routing table: packages/routing/routes.json. */
export const ROUTES: Routes = routes;

/** Names the zone that owns a path, e.g. zoneFor("/docs/routing") === "blog". */
export const zoneFor = createRouter(ROUTES);
