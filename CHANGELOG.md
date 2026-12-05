# Changelog

All notable changes to publishable Next Foundation packages will be documented here.

The format follows [Keep a Changelog](https://keepachangelog.com/), and the project adheres to [Semantic Versioning](https://semver.org/). After P25, Changesets will maintain per-package changelogs during the Version Packages workflow ([Release Strategy](./docs/guides/release-strategy.md)).

## [Unreleased]

### Added

- End-to-end `create-next-foundation` and `next-foundation-cli` (`add`, `list`, `generate`, `doctor`) on `@next-foundation/generator-core` with bundled templates, modules, profiles, and generators (P19–P22).
- Packed-tarball CLI compatibility matrix across Linux / macOS / Windows and Node 24 / 26 (P23).
- MIT license, open-source contributor docs, CLI/module/troubleshooting guides, and production audit checklist (P24).

### Notes

- Workspace packages remain `private: true` at version `0.0.0` until the P25 publish pipeline.
- No npm registry release has been cut yet; do not treat `0.0.0` tarballs as a stable public API.
