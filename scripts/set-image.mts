// Points one zone of one environment at an image:
//   node scripts/set-image.mts <env> <zone> <repository> <tag>
//   node scripts/set-image.mts kind blog ghcr.io/owner/repo/blog 0123abcd...
// Rewrites `repository:` and `tag:` in the image block of deploy/envs/<env>/<zone>.yaml and leaves the rest of the
// file as it is. CI runs it after publishing an image; rolling back is reverting the commit that holds the change.
// When the file already names a later commit of this repository, it is left alone, so a slow pipeline cannot put
// an older build back.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const [env, zone, repository, tag] = process.argv.slice(2);
if (!env || !zone || !repository || !tag) {
  console.error("usage: node scripts/set-image.mts <env> <zone> <repository> <tag>");
  process.exit(2);
}
const file = new URL(`../deploy/envs/${env}/${zone}.yaml`, import.meta.url);
const text = readFileSync(file, "utf8");
const block = /^image:\n((?:[ \t]+.*\n)+)/m.exec(text);
if (!block) throw new Error(`${file.pathname}: no image block`);
const current = /^\s+tag:\s*"?([^"\s]+)"?/m.exec(block[1])?.[1];

const isCommit = (value?: string) => !!value && /^[0-9a-f]{40}$/.test(value);
const isAncestor = (older: string, newer: string) => {
  try {
    execFileSync("git", ["merge-base", "--is-ancestor", older, newer], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
};
if (current && current !== tag && isCommit(current) && isCommit(tag) && isAncestor(tag, current)) {
  console.log(`${env}/${zone}: kept ${current}, which is later than ${tag}`);
  process.exit(0);
}

let lines = block[1];
for (const [key, value] of [["repository", repository], ["tag", tag]] as const) {
  const pattern = new RegExp(`^(\\s+${key}:).*$`, "m");
  if (!pattern.test(lines)) throw new Error(`${file.pathname}: no image.${key}`);
  lines = lines.replace(pattern, `$1 ${value}`);
}
writeFileSync(file, text.replace(block[1], lines));
console.log(`${env}/${zone}: ${repository}:${tag}${current && current !== tag ? ` (was ${current})` : ""}`);
