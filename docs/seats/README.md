# Seats

Four optional jobs share one server board and queue. A plugin installation works without the seats kit.
The maintainer's desk holds the seat table and team file. The kit places the table untracked in each
participating clone. A seat listed here is a role, not evidence that a session is running.

| Seat | Where | Responsibility | Priming |
|---|---|---|---|
| lead | Server | Shared service, backend, dashboard operations, releases to the server and queue routing | [LEAD.md](LEAD.md) |
| runner | Server | Scheduled checks, connectors, public reads and clean headless browser | [RUNNER.md](RUNNER.md) |
| local-lead | Laptop | User requests, product and dashboard development, plugin, research and coordination | [LOCAL_LEAD.md](LOCAL_LEAD.md) |
| chrome | Laptop | Assigned checks in the maintainer's existing browser | [CHROME.md](CHROME.md) |

## Sharing work

- The leads use the same [roadmap](../ROADMAP.md) and repository channel. Before starting, name the item,
  scope and owner there. For code, include the page or files and reserve any migration number with the
  server lead. Pull with rebase before starting and before a fast-forward push.
- Check access first. A job that needs a particular connector or browser stays with the worker that has it.
  For portable work, compare recent quota reports, including the time and both usage windows when known.
  Treat stale or missing readings as unknown. Prefer the lead with more headroom. The laptop takes the
  larger share while it has more quota. Assignment is coordinated by the leads, not automatic.
- One owner at a time. When switching, name the next owner, finished portion, evidence location, unresolved
  questions and next step in the same topic. The recipient acknowledges before resuming. Keep private data
  out of the public repository. Transfer ownership of research, never a token, session or active lease.
- The tracker assigns queue work. Workers check the current lease and generation before recording. Stop if
  the lease has changed. A lead can investigate and prepare findings without claiming a worker's job.
- The server lead alone deploys and restores. Report the deployed commit and check the live result from
  the laptop. A passing test or push alone does not establish deployment.
