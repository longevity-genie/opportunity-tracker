**opportunity-tracker: where it stands** (kept current by the lead)

Seats adopted 2026-12-26: lead and runner on the server, chrome in the maintainer's own browser. The shared tracker core runs on the server, headless, with an empty board; nobody outside the server can reach it yet.

**Next**
1. ⏳ HTTPS proxy for the tracker's address: the maintainer (root), asked in *shared server*. Blocks everything below.
2. ⏳ GitHub sign-in for the dashboard (OAuth app, allowlist): the maintainer.
3. Pilot one public source end to end, twice, no duplicate update (RM2): runner, with the lead; after 1.
4. Route blocked public sources to the maintainer's browser (`fallback`): lead; once a catalog exists.
5. Bring existing applications over (RM1): lead.
