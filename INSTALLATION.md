# Installation Guide — MailShield AI (v4.0.0)

MailShield AI is a local-first Chrome Extension (Manifest V3) for Gmail (`https://mail.google.com/`). It runs 100% locally in your browser with zero external API calls or telemetry.

---

## Prerequisites

- **Google Chrome** (or a compatible Chromium-based browser supporting Manifest V3)
- A standard desktop **Gmail** session (`https://mail.google.com/`)

---

## Step-by-Step Chrome Installation (Load Unpacked)

### 1. Download or Clone the Repository

Choose either option to get the extension files onto your computer:

- **Option A — Git Clone:**
  ```bash
  git clone https://github.com/hacker-cmyk-byte/MailShield-AI.git
  ```
- **Option B — Download ZIP from GitHub:**
  1. Open the repository page on GitHub: `https://github.com/hacker-cmyk-byte/MailShield-AI`
  2. Click **Code** -> **Download ZIP**.
  3. Extract the downloaded archive to a permanent folder on your computer.

> **Important:** Keep the extracted folder in a permanent location. Chrome reads unpacked extensions directly from that directory and will disable the extension if the folder is deleted or moved.

---

### 2. Open Chrome Extensions

1. Launch Google Chrome.
2. Type `chrome://extensions` into the address bar and press **Enter**.

---

### 3. Enable Developer Mode

1. Look at the **top-right corner** of the `chrome://extensions` page.
2. Turn **ON** the **Developer mode** toggle switch.

---

### 4. Click "Load unpacked"

1. Once Developer mode is enabled, a toolbar appears at the **top-left** of the page.
2. Click the **Load unpacked** button.

---

### 5. Select the Extension Folder

1. In the folder picker dialog, select the repository root folder containing `manifest.json` (for example, `MailShield-AI/` or the extracted folder inside `MailShield-AI-main/` that directly contains `manifest.json`).
2. Click **Select Folder**.

> **Note:** If you extracted a GitHub source ZIP and it created a nested folder (e.g., `MailShield-AI-main\MailShield-AI-main\`), select the inner folder that contains `manifest.json`.

---

## Verify Installation

After loading the folder, confirm the extension card appears with:

- **Name:** `MAILSHIELD AI - Email Security Shield`
- **Version:** `4.0.0`
- **Status:** Enabled (toggle ON)
- **Inspect views:** `service worker`

Expected permissions (via **Details** on the extension card):
- Site access limited strictly to `https://mail.google.com/*`
- Minimal extension permissions (`storage`, `activeTab`)

---

## Using MailShield AI in Gmail

1. Click the **Extensions** puzzle icon in Chrome's top-right toolbar and **Pin** **MAILSHIELD AI**.
2. Open or refresh (`F5`) Gmail at `https://mail.google.com/`.
3. Open any email message.
4. Click the **MailShield AI** toolbar icon to open the popup dashboard and inspect:
   - Overall Threat Score gauge (`0–100`) and risk category
   - Email Extraction Status
   - Sender & Domain Verification
   - Email Authentication (`SPF`, `DKIM`, `DMARC`)
   - URL & Domain Inspection
   - Attachment Risk Analysis
   - Body Content & Credential Integrity
5. Use the sun/moon icon in the popup header to switch between Light and Dark themes.

---

## Troubleshooting

- **"Gmail Disconnected" in Popup:** Refresh your open Gmail tab (`F5` or `Ctrl+R` / `Cmd+R`) after installing or reloading the extension so the content script attaches cleanly.
- **"No Message Open" in Popup:** MailShield AI inspects individual opened email views rather than the inbox message list. Click an email thread to view its analysis.
- **Updating After Pulling New Changes:** Open `chrome://extensions`, locate **MAILSHIELD AI - Email Security Shield**, and click the **Reload** circular arrow icon, then refresh any open Gmail tabs.

---

## Uninstallation

1. Navigate to `chrome://extensions`.
2. Find **MAILSHIELD AI - Email Security Shield**.
3. Click **Remove** and confirm.
4. Chrome immediately removes the extension and clears its temporary session data.
