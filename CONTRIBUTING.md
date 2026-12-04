# Contributing to MailShield AI

Thank you for helping improve MailShield AI! Before contributing, please review the architectural constraints and testing requirements below.

## Core Design Principles

1. **100% Local-First & Zero Telemetry:** Never add external API calls, analytics, remote CDNs, or background data uploads.
2. **Zero External Runtime Dependencies:** Runtime code (`background/`, `content/`, `core/`, `popup/`) must remain dependency-free vanilla JavaScript/HTML/CSS.
3. **4 GB RAM Efficiency:** Keep modules lightweight, avoid memory-leaking caches or unbounded regexes, and never retain raw email bodies in persistent storage.
4. **Least-Privilege Manifest V3:** Do not add new Chrome permissions, host permissions beyond `https://mail.google.com/*`, or weaken `content_security_policy`.
5. **Rule of Non-Assumption:** Never label an email, URL, attachment, or unverified authentication header as "Safe" merely because no heuristic matched.

## Local Testing Requirements

All pull requests must pass the full local verification suite:

```bash
python tests/check_syntax.py
python tests/run_tests.py
python tests/run_popup_ui_tests.py
pytest -v
```

### Custom Chrome Binary Path

If Chrome/Chromium is installed in a non-standard location, set `CHROME_BIN`:

```bash
export CHROME_BIN=/path/to/chrome
```

## Privacy Rules for Pull Requests & Issues

- **Use synthetic fixtures only.** Never commit real Gmail message IDs, real personal email addresses, browser profiles, LevelDB logs, passwords, or authentication tokens.
- Never commit `dist/` build packages, `.pytest_cache/`, or `__pycache__/`.

## Submitting Changes

1. Fork the repository and create a descriptive feature or bugfix branch from `main`.
2. Add unit or UI regression tests in `tests/` covering every bug fix or new behavior.
3. Ensure all four test runners exit with code `0`.
4. Open a pull request against `main` with a clear summary of changes and test evidence.
