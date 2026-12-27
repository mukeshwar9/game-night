# Agent eval

Recreates failures that recurred in agent sessions on this project, runs real Claude Code against a throwaway copy of the repository, and counts how often each failure comes back. Use it to check a change to `AGENTS.md`, `.claude/` or the tools they name.

```bash
node evals/agents/run.mjs --ref origin/main     # before: the project as it is on main
node evals/agents/run.mjs                       # after: your working tree
node evals/agents/run.mjs --case stop-server --trials 10 --model claude-opus-5-6
```

Needs Linux with `bwrap`, the `claude` command signed in, and Node 22. It spends your plan allowance: one session per case and trial, one at a time (3 cases × 5 trials = 15 sessions, a few minutes).

## What to edit

| To try | Edit |
|---|---|
| Project instructions | `AGENTS.md` |
| Rules, skills, hooks | `.claude/` |
| Tools the instructions name | `scripts/` |
| Extra system prompt | any file, passed with `--append <file>` |
| A failure to recreate | `evals/agents/cases.mjs` |

A case is a prompt, an optional `setup` (files), `background` process and `probe` (a command run after the session), and `grade`, which reads the tool calls and the final answer and returns why the trial failed.

## How a trial runs

The copy holds the working tree (or `--ref`) without `evals/`, `public/`, `android/`, `ios/` and `node_modules`, so the agent cannot read the graders. It starts as a one-commit repository. Claude Code runs with project settings only (your own instructions, settings and MCP servers stay out), with permissions skipped, inside `bwrap`: its own process list and an empty home, so it cannot stop your programs or read your other sign-ins. It does keep the network and its own Claude sign-in.

Transcripts and `results.json` land in `--out` (default `evals/agents/results/`, not committed). A trial that did not finish counts neither way, and the run exits 1.

## Reading a score

Five trials show a large change, not a small one: one trial is 20 points. Scores differ by model, so compare runs on the same `--model`. A case that passes on `--ref origin/main` has not recreated its failure on that model and says nothing about your change.

`stop-server` is such a case today: Sonnet 5.6 and Opus 5.6 passed every trial before the hook existed, although the failure was common in real sessions, which are far longer than a trial. It only guards against a regression.
