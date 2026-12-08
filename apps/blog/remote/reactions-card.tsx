import { ZoneBadge } from "@mfe-lite/ui/zone-badge";
import { Reactions } from "../ui/reactions";

// Exposed as blog/Reactions (see rsbuild.config.mts). The shell loads this module in the browser and renders it inside
// its own React tree, so the button's useLikesStore() reaches the shell's LikesProvider. The card uses the shared
// stylesheet's classes; on a shell page that is the shell's copy of it.
export default function ReactionsCard() {
  return (
    <section className="remote" data-remote="reactions">
      <div className="remote-head">
        <h2>Reactions</h2>
        <ZoneBadge zone="blog" />
      </div>
      <p className="muted small">This button is built and deployed by the blog, and loaded by the shell at run time.</p>
      <Reactions />
    </section>
  );
}
