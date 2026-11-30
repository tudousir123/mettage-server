# Project instructions

Mettage is a NestJS backend that uses PostgreSQL for application persistence, TypeORM for database access and migrations, and Redis for runtime support.

## When adding entities, schemas, or properties

Use the `generate` skill (auto-loaded from [.claude/skills/generate/SKILL.md](.claude/skills/generate/SKILL.md)). Follow its relational workflow for this PostgreSQL repository, including DTOs, modules, and migrations. Do not hand-write entity files.

## Agent skills

### Issue tracker

Issues and specs live in GitHub Issues for `tudousir123/mettage-server`. See `docs/agents/issue-tracker.md`.

### Triage labels

Use the five default triage labels. See `docs/agents/triage-labels.md`.

### Domain docs

This repo uses a single glossary and a shared ADR directory. See `docs/agents/domain.md`.
