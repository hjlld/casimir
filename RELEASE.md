# Casimir SDK releases

The release workflow publishes the five public `@casimir-gpu/*` packages with
npm Trusted Publishing and provenance from the GitHub Actions OIDC identity.
No npm token is stored in this repository.

## One-time setup

1. On npmjs.com, open each public package's **Settings → Trusted Publisher**
   and add a GitHub Actions publisher with owner `hjlld`, repository
   `casimir`, workflow filename `release.yml`, and no environment. Configure
   all five packages: `@casimir-gpu/gpu`, `@casimir-gpu/jolt-physics`,
   `@casimir-gpu/three`, `@casimir-gpu/sdk`, and `@casimir-gpu/mcp`.
2. In the `hjlld/casimir` GitHub repository, add an Actions secret named
   `WEBSITE_SYNC_TOKEN`. Use a fine-grained PAT owned by the account that can
   dispatch workflows in `hjlld/casimir-website`; grant it access to that
   repository and **Contents: Read and write** permission. The token is only
   needed for the cross-repository `repository_dispatch`.
3. In Cloudflare, confirm that the website project is connected to the
   production branch deployed from `hjlld/casimir-website`. Cloudflare build
   credentials stay with the website project; this repository needs none.

The website workflow owns its incremental docs, demos, skills sync, and
Cloudflare deployment. A missing `WEBSITE_SYNC_TOKEN` produces a workflow
notice after npm publication rather than rolling back a successful release.

## Cutting a release

```sh
npm run version:bump -- 0.2.1
npm run release:preflight -- --expect-tag v0.2.1
git add package.json package-lock.json packages/*/package.json
git commit -m "release: v0.2.1"
git tag v0.2.1
git push origin rhi-opensdk v0.2.1
```

Pushing the version tag runs all static gates, validates the packed packages
as an isolated TypeScript consumer, publishes in dependency order while
skipping exact npm versions that already exist, refreshes the GitHub Release
notes, and dispatches `casimir-sdk-release` to the website repository.

Manual dispatch defaults to `dry_run: true`, which exercises every gate and
every package's `npm publish --dry-run` without changing npm, GitHub
Releases, or the website.
