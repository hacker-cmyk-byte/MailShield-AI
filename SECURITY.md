# Security Policy — MailShield AI

## Security Architecture Commitments

MailShield AI is a **100% client-side, local-first** Chrome Extension (Manifest V3) designed for low-memory environments:

- **Zero Telemetry & Zero Network Transmission:** All email inspection, URL evaluation, attachment screening, body heuristics, and threat scoring run locally inside Chrome's V8 engine. No email data is transmitted to external servers.
- **Minimal Permissions:** Strictly `storage` and `activeTab`, scoped to `https://mail.google.com/*`.
- **Ephemeral Session Storage:** Active analysis metadata is redacted of raw email bodies (`sanitizeEmailForStorage`) and held only in `chrome.storage.session`, purged on tab closure or browser exit.
- **Strict Content Security Policy:** `script-src 'self'; object-src 'self';`.

## Supported Versions

| Version | Supported |
| :--- | :--- |
| `4.0.x` | Yes |
| `< 4.0.0` | No (upgrade to `4.0.0` or newer) |

## Reporting a Vulnerability

If you discover a security vulnerability, privacy leak, XSS/HTML sanitization bypass, or permission boundary issue in MailShield AI:

1. **Do NOT open a public GitHub issue** for undisclosed security vulnerabilities.
2. Submit a private report using GitHub **Private Vulnerability Reporting** at:
   `https://github.com/hacker-cmyk-byte/MailShield-AI/security/advisories/new`
3. Include:
   - Affected component/file and MailShield AI version
   - Minimal **synthetic** proof-of-concept reproducing the issue (never include real personal emails, Gmail message IDs, cookies, tokens, or passwords)
   - Expected vs. actual behavior and potential security impact

## Out-of-Scope Issues

- Gmail web interface DOM changes introduced upstream by Google (`mail.google.com`) that cause temporary extraction failures rather than security bypasses.
- Limitations inherent to heuristic, offline-only analysis (for example, zero-day phishing domains without reputation feeds).
