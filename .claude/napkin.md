# Napkin Runbook

## Curation Rules
- Re-prioritize on every read.
- Keep recurring, high-value notes only.
- Max 10 items per category.
- Each item includes date + "Do instead".

## Execution & Validation (Highest Priority)
1. **[2026-12-03] Ports 3000/5173 and `apps/api/.data` belong to the user**
   Do instead: run a private API (`PGLITE_DIR=memory SEED_DEMO=true PORT=…`) and Vite (`API_URL=… npx vite --port …`).
2. **[2026-12-03] "It feels slow" needs a measurement first**
   Do instead: compare idle CPU and React render counts with puppeteer before optimizing.

## Shell & Command Reliability
1. **[2026-12-03] Long Bash heredocs fail with "unexpected EOF" and run nothing**
   Do instead: create files with Write; do bulk edits with a Python script in the scratchpad.

## Domain Behavior Guardrails
1. **[2026-12-03] DataTable rows are memoized by their data**
   Do instead: pass `data` and `columns` through `useMemo`, and put everything a cell reads in the `columns` deps.
2. **[2026-12-14] `FormDialog` saves from FormData, so an unmounted field reads as "off"**
   Do instead: mark a tab `lazy` only if the save skips its fields when they are missing (see `readPermissions`).
