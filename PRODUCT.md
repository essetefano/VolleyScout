# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Single-file HTML/CSS/JS (demo-volleyscout-diretta.html), installable as an offline PWA (manifest.webmanifest, sw.js). The earlier React version in app/ was removed once the HTML version covered roster and libero management.

## Users

The primary user is a volleyball coach or assistant on the bench, using a tablet during a match.

## Product Purpose

VolleyScout helps staff record and review volleyball match statistics while keeping score, player activity, and rotation context together. Success means match events can be captured quickly and the resulting statistics remain understandable and consistent.

## Operating Context

The app is used courtside during live play, primarily on a tablet and by touch. Staff also review match and rotation summaries after play.

## Capabilities and Constraints

- Manage a match roster, lineups, libero assignments, substitutions, and up to five sets.
- Record player skill events, manually adjust the score, inspect rotations and event history, and undo actions.
- Calculate player, team, set, and rotation statistics and export match data.
- Match state is stored on the device (localStorage) and survives reloads and offline use; no backend or cross-device synchronization.
- The full workflow described in the supplied VolleyScout specification is in scope.
- The first launch starts with an empty match to configure, not the sample roster.

## Brand Commitments

The product name is VolleyScout. Use Italian for the app interface, following the supplied Italian specification.
Use a classic sports dashboard as the committed visual direction, with familiar conventions and no specific external product reference.

## Evidence on Hand

The user supplied “VolleyScout Excel Touch — Logica di funzionamento.md” as the functional specification. It describes the data model, volleyball scoring and rotation rules, statistics, and known issues. No production logo or other brand assets were supplied.

## Product Principles

- Make live match actions fast and reliable by touch.
- Prioritize score and rotation updates during live play.
- Keep score, player statistics, and rotation context consistent.
- Make current match state and the latest recorded action easy to verify.
- Preserve match data locally and make it exportable.

## Accessibility & Inclusion

Tablet usability is the first priority. Controls must support touch-first use and readable match-side interaction.
