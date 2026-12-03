---
name: playwright-ui
description: Use for frontend work, UI and UX review, screenshots, browser verification, and reproducing functional UI bugs with a local or authorized test application.
---

Use the project's Playwright MCP from `.codex/config.toml` with its isolated headless Chromium. If it is unavailable, use the repository's existing Playwright runner, if any, or run Playwright locally with a fresh context.

1. Start the documented local app against test data. Use a local or authorized test URL, not a write-capable production session.
2. Check the changed screen on narrow mobile and desktop widths (for example, 390×844 and 1280×800) and TV width when the change affects a display. Exercise the changed flow through the same controls the user sees. Check keyboard interaction and focus when relevant; check for console errors, failed requests and unintended overflow. Refresh to verify persistence only for flows that should persist.
3. Capture screenshots when the review is visual. Use disposable test data, report the actual viewports and paths checked, and disclose what could not be verified in Chromium (for example, native Telegram or physical TV behavior). Do not report a build or a static snapshot as an end-to-end pass.

Setup: trust this project in Codex and open a fresh session, then check `/mcp` if the browser tools are missing. The server uses pinned `@playwright/mcp@0.0.86`; it needs Node.js 20+ and Chromium. If Playwright reports a missing browser, use its `browser_install` tool for the same server or the repository's documented browser setup.
