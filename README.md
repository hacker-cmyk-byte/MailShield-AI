# MailShield AI

A privacy-focused Chrome extension for analyzing potentially malicious emails directly within Gmail.

MailShield AI examines email headers, sender information, URLs, attachments, and message content to identify suspicious indicators. It combines these findings into an overall risk assessment with supporting evidence.

## Features

- **Sender Analysis** – Examines sender addresses and identifies potential spoofing indicators.
- **Email Authentication** – Evaluates SPF, DKIM, and DMARC information when available.
- **URL Analysis** – Inspects links and domains for suspicious characteristics.
- **Attachment Analysis** – Identifies potentially risky attachment types and conditions.
- **Body Analysis** – Detects suspicious language, credential requests, and phishing-related patterns.
- **Threat Scoring** – Combines findings from multiple analysis modules into a risk score.
- **Evidence-Based Results** – Explains individual findings instead of relying only on a risk score.

## How It Works

MailShield AI runs inside the Gmail interface.

When an email is opened, the extension extracts available email information and passes it through its local analysis modules. Each module evaluates a different part of the email. The results are combined by the threat scoring engine to produce an overall assessment.

The analysis is rule-based and deterministic. It does not depend on a remote AI service or external threat-analysis API.

## Privacy

Privacy is a core design consideration.

- Email analysis is performed locally in the browser.
- Email content is not transmitted to external servers.
- No telemetry or tracking is implemented.
- No external scripts, CDN dependencies, or paid APIs are required.

## Technology

- JavaScript
- HTML
- CSS
- Chrome Extension Manifest V3
- Python-based test utilities

## Testing

The repository includes automated testing and validation resources.

- **Security Checks** – Checks extension security-related configuration.
- **JavaScript Syntax Validation** – Checks JavaScript files for syntax errors.
- **Unit Tests** – Tests individual analysis and security-related modules.
- **Threat Analysis Tests** – Validates detection and scoring behavior.
- **Popup UI Tests** – Tests popup interface behavior.
- **CI Workflow** – GitHub Actions workflow for automated checks.
- **Issue Templates** – Templates for bug reports and feature requests.
- **Dependabot Configuration** – Repository dependency update configuration.

## Limitations

MailShield AI provides security indicators for investigation, not definitive proof that an email is malicious or safe.

SPF, DKIM, and DMARC results may be marked as unavailable when the required evidence cannot be accessed or verified. A low risk score should not be treated as a guarantee of safety.

## Development Status

MailShield AI is under active development. Detection logic, features, and test coverage may change as development continues.

For setup instructions, refer to [INSTALLATION.md](INSTALLATION.md).

For security-related concerns, refer to [SECURITY.md](SECURITY.md).

For contribution guidelines, refer to [CONTRIBUTING.md](CONTRIBUTING.md).
