# Phase 2 PPTX/PDF import probe

This directory is an isolated technical probe. It is not wired into the Next.js
editor, Supabase schema, authentication, publication flow, or production deploy.

The probe validates extension, declared MIME, file signature, size, page count,
PDF active content, PPTX macros/embedded objects, archive expansion, randomized
object keys, owner isolation, progress events, retry attempts, output page count,
pixel dimensions, blank-page candidates, elapsed time, and approximate converter
working set.

Limits used by the probe:

- 50 MiB source file
- 100 pages
- 5,000 PPTX archive entries
- 500 MiB expanded PPTX content
- 100:1 maximum archive compression ratio
- 144 DPI PNG page backgrounds

The Windows PowerPoint COM path is only a local high-fidelity baseline. It is not
the recommended production worker. A production candidate should run LibreOffice
headless plus Poppler in a network-disabled, non-root, read-only container with
CPU, memory, wall-time, temporary-disk and process limits. That candidate must be
benchmarked separately before editor integration.
