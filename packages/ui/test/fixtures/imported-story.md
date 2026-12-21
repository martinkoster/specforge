---
id: US-017
title: Java 25 Migration
status: ready for development
size: L
epic: Plattform
---

# US-017: Java 25 Migration

## Beschreibung

Als **Entwickler** möchte ich auf Java 25 migrieren, damit _neue Sprachfeatures_ genutzt werden können.

## Akzeptanzkriterien

- [ ] AC-1: Der Build läuft mit `--release 25`.
- [x] AC-2: Alle Tests sind grün.
- [ ] AC-3: Die CI nutzt das JDK 25.

## Blockers

- US-016 ist noch nicht `done`.

| Größe | Anzahl |     | Status | Anzahl |
| ----- | ------ | --- | ------ | ------ |
| S     | 3      |     | done   | 2      |
| L     | 1      |

<!-- Kommentar: nicht anfassen -->

```bash
mvn -q verify
```
