// Shared header, rendered by each zone. The zone badge says which app rendered the page;
// the likes badge reads the LikesProvider that the zone's layout renders around it.
import { LikesBadge } from "./likes/client";
import { Nav } from "./nav";
import { ZoneBadge, type Zone } from "./zone-badge";
import { ZoneLink } from "./zone-link";

export function Header({ zone }: { zone: Zone }) {
  return (
    <header className="header">
      <ZoneLink zone={zone} href="/" className="brand">
        <span className="brand-mark" aria-hidden="true" />
        MFE Lite
      </ZoneLink>
      <Nav zone={zone} />
      <div className="status">
        <LikesBadge />
        <ZoneBadge zone={zone} />
      </div>
    </header>
  );
}
