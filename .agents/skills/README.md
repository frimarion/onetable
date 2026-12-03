# Design and browser tooling

Project-scoped setup. A fresh clone contains both design skills and the Codex configuration. In Codex, trust the project and reopen the session if the tools have not loaded. `/skills` lists the skills; `/mcp` shows Playwright. On a new computer, Node.js 20+ and a Chromium install may be required. No personal browser profile or Impeccable edit hook is configured.

- Impeccable 4.13.1: [upstream Codex package](https://github.com/pbakaus/impeccable/tree/1b869a1e565a7e7961b5b1f7698a85e11700f84e/.agents/skills/impeccable), Apache-2.0. The upstream launcher may download its pinned binary on first use.
- Frontend Design: [upstream skill](https://github.com/anthropics/skills/tree/6e83444ffacecd38b93d1be8381967de84a427f6/skills/frontend-design), Apache-2.0.
- Browser: [Playwright MCP](https://github.com/microsoft/playwright-mcp), pinned in project configuration. Project test suites remain separate.
