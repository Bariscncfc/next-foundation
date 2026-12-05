# Changelog

All notable changes to publishable Next Foundation packages will be documented here.

The format follows [Keep a Changelog](https://keepachangelog.com/), and the project adheres to [Semantic Versioning](https://semver.org/). Changesets maintains per-package changelogs during the Version Packages workflow ([Release Strategy](./docs/guides/release-strategy.md)).

## [Unreleased]

### Added

- End-to-end `create-next-foundation` and `next-foundation-cli` (`add`, `list`, `generate`, `doctor`) on `@next-foundation/generator-core` with bundled templates, modules, profiles, and generators (P19–P22).
- Packed-tarball CLI compatibility matrix across Linux / macOS / Windows and Node 24 / 26 (P23).
- MIT license, open-source contributor docs, CLI/module/troubleshooting guides, and production audit checklist (P24).
- npm Trusted Publishing release workflow, Changesets public access, packaging validation, and `v1.0.0` draft notes (P25).

### Notes

- Publishable packages are no longer `private`; versions remain `0.0.0` until the Version Packages PR bumps them to `1.0.0`.
- No npm registry release has been cut yet; do not treat `0.0.0` as a stable public API.
- Draft notes: [docs/releases/v1.0.0-draft.md](./docs/releases/v1.0.0-draft.md).
