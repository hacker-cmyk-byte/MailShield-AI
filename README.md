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
- **Evidence-Based Results** – Provides explanations for individual findings instead of relying only on a risk score.

## How It Works

MailShield AI runs inside the Gmail interface.

When an email is opened, the extension extracts the available email information and passes it through its local analysis modules. Each module evaluates a different part of the email. The results are combined by the threat scoring engine to produce an overall assessment.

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

## Installation

1. Clone or download this repository.
2. Open Chrome and navigate to `chrome://extensions/`.
3. Enable Developer mode.
4. Select **Load unpacked**.
5. Choose the project directory containing `manifest.json`.

The extension will be loaded into Chrome and can be used with Gmail.

## Testing

The project includes automated tests for:

- Security checks
- JavaScript syntax validation
- Threat analysis logic
- Popup interface behavior
- Python test wrappers

## Limitations

MailShield AI provides indicators for security investigation, not definitive proof that an email is malicious or safe.

SPF, DKIM, and DMARC results may be marked as unavailable when the required evidence cannot be accessed or verified. A low risk score should not be treated as a guarantee of safety.

## Development Status

The project is under active development. Features, detection logic, and test coverage may change as development continues.
