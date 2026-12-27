# Opportunity Tracker for Claude Code and Codex

Use your own agent to verify calls, report a deadline or find an unanswered question. Run the core locally or point this plugin at your team’s tracker. A paired laptop worker only receives Chrome jobs assigned to its token.

Install Bun on the machine that runs the plugin. Run the tracker-setup skill, then tracker-run for public sources or tracker-chrome for jobs that require your existing browser profile. Enable Claude in Chrome or the Codex Chrome integration for browser work. The core owns the database and signs users in through the dashboard.

See the [repository instructions](https://github.com/longevity-genie/opportunity-tracker) for the deployment options and client configuration.

From a published checkout, Claude Code can install the plugin with the following command.

```
/plugin install opportunity-tracker --marketplace longevity-genie/opportunity-tracker
```

To join a team after working alone, ask tracker-setup to move your local tracker to the shared server. You see a preview first, and nothing the server already has is changed.

To start with what your team already has, ask tracker-fill to read its folders, old lists and public profiles. It imports the people, projects and past applications, including the rejected ones.

Use tracker-update to apply a specific change to a list or reconcile a message with an existing opportunity. The tracker-run skill uses the same matching and evidence rules for scheduled server sources.
