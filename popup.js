/**
 * MailShield AI - Popup Controller
 * Manages theme preference, queries current Gmail tab, renders extracted email metadata.
 * Cleanly distinguishes between:
 *  1. Content script disconnected (needs page refresh)
 *  2. No Gmail message currently open (inbox list view)
 *  3. Extraction failed
 *  4. Successful extraction (first-time vs refreshed)
 */

async function initPopup() {
  const statusDot = document.getElementById('status-dot');
  const statusText = document.getElementById('status-text');
  const statusSubtext = document.getElementById('status-subtext');
  const emailView = document.getElementById('email-view');
  const emailSubject = document.getElementById('email-subject');
  const emailSenderName = document.getElementById('email-sender-name');
  const emailSenderAddress = document.getElementById('email-sender-address');
  const statLinks = document.getElementById('stat-links');
  const statAttachments = document.getElementById('stat-attachments');
  const statWords = document.getElementById('stat-words');
  const mailedDomain = document.getElementById('mailed-domain');
  const signedDomain = document.getElementById('signed-domain');
  const senderStatusPill = document.getElementById('sender-status-pill');
  const senderIndicatorsList = document.getElementById('sender-indicators-list');
  const urlStatusPill = document.getElementById('url-status-pill');
  const urlCountTotal = document.getElementById('url-count-total');
  const urlCountFlagged = document.getElementById('url-count-flagged');
  const urlCountClean = document.getElementById('url-count-clean');
  const urlFindingsList = document.getElementById('url-findings-list');
  const attachmentStatusPill = document.getElementById('attachment-status-pill');
  const attachmentCountTotal = document.getElementById('attachment-count-total');
  const attachmentCountFlagged = document.getElementById('attachment-count-flagged');
  const attachmentCountClean = document.getElementById('attachment-count-clean');
  const attachmentFindingsList = document.getElementById('attachment-findings-list');
  const bodyStatusPill = document.getElementById('body-status-pill');
  const bodyFindingsList = document.getElementById('body-findings-list');
  const threatScoreCard = document.getElementById('threat-score-card');
  const threatScoreNumber = document.getElementById('threat-score-number');
  const threatLevelBadge = document.getElementById('threat-level-badge');
  const threatScoreSummary = document.getElementById('threat-score-summary');
  const gaugeFill = document.getElementById('gauge-fill');
  const threatScoreBreakdown = document.getElementById('threat-score-breakdown');
  const threatBreakdownChips = document.getElementById('threat-breakdown-chips');
  const badgeSpf = document.getElementById('badge-spf');
  const spfVal = document.getElementById('spf-val');
  const badgeDkim = document.getElementById('badge-dkim');
  const dkimVal = document.getElementById('dkim-val');
  const badgeDmarc = document.getElementById('badge-dmarc');
  const dmarcVal = document.getElementById('dmarc-val');
  const authEvidenceNotes = document.getElementById('auth-evidence-notes');
  const btnScan = document.getElementById('btn-scan');
  const btnSpinner = document.getElementById('btn-spinner');
  const btnText = document.getElementById('btn-text');
  const refreshFeedback = document.getElementById('refresh-feedback');
  const feedbackIcon = document.getElementById('feedback-icon');
  const feedbackText = document.getElementById('feedback-text');
  const lastExtractedTime = document.getElementById('last-extracted-time');
  const themeToggleBtn = document.getElementById('theme-toggle');

  let previousEmailSignature = null;
  let feedbackTimer = null;

  const THEME_STORAGE_KEY = 'mailshieldTheme';

  // 0. Restore saved theme preference immediately (light is default)
  await restoreSavedTheme();

  // 1. Query the active Gmail tab
  queryActiveTabEmail();

  // Theme Toggle Handler
  if (themeToggleBtn) {
    themeToggleBtn.addEventListener('click', () => {
      const currentTheme = getActiveTheme();
      const nextTheme = currentTheme === 'dark' ? 'light' : 'dark';
      setTheme(nextTheme);
    });
  }

  // Manual Trigger / Refresh Button
  btnScan.addEventListener('click', () => {
    triggerTabExtraction();
  });

  // 3. Listen for asynchronous threat score updates from content script
  if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage && typeof chrome.runtime.onMessage.addListener === 'function') {
    chrome.runtime.onMessage.addListener((message) => {
      if (message && message.type === 'MAILSHIELD_THREAT_SCORE_UPDATED' && message.payload?.email) {
        renderEmailData(message.payload.email);
      }
    });
  }

  /**
   * Returns normalized active theme ('light' or 'dark')
   */
  function getActiveTheme() {
    return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  }

  /**
   * Applies the visual theme and accessibility attributes without touching backend settings
   */
  function applyTheme(theme) {
    const normalized = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', normalized);
    if (themeToggleBtn) {
      const isDark = normalized === 'dark';
      themeToggleBtn.setAttribute('aria-pressed', isDark ? 'true' : 'false');
      const label = isDark ? 'Switch to light theme' : 'Switch to dark theme';
      themeToggleBtn.setAttribute('aria-label', label);
      themeToggleBtn.setAttribute('title', label);
    }
    return normalized;
  }

  /**
   * Restores persisted theme from chrome.storage.local (with localStorage fallback in harnesses)
   */
  async function restoreSavedTheme() {
    let savedTheme = 'light';
    try {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        const data = await chrome.storage.local.get([THEME_STORAGE_KEY]);
        if (data && (data[THEME_STORAGE_KEY] === 'dark' || data[THEME_STORAGE_KEY] === 'light')) {
          savedTheme = data[THEME_STORAGE_KEY];
        }
      } else if (typeof localStorage !== 'undefined') {
        const localTheme = localStorage.getItem(THEME_STORAGE_KEY);
        if (localTheme === 'dark' || localTheme === 'light') {
          savedTheme = localTheme;
        }
      }
    } catch (e) {
      savedTheme = 'light';
    }
    return applyTheme(savedTheme);
  }

  /**
   * Updates and persists user theme preference strictly under mailshieldTheme key
   */
  async function setTheme(theme) {
    const normalized = applyTheme(theme);
    try {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        await chrome.storage.local.set({ [THEME_STORAGE_KEY]: normalized });
      } else if (typeof localStorage !== 'undefined') {
        localStorage.setItem(THEME_STORAGE_KEY, normalized);
      }
    } catch (e) {
      console.warn('[MailShield AI] Could not save theme preference:', e);
    }
    return normalized;
  }

  /**
   * Toggles the button loading state & spinner
   */
  function setLoadingState(isLoading) {
    if (isLoading) {
      btnScan.disabled = true;
      if (btnSpinner) btnSpinner.classList.remove('hidden');
      if (btnText) btnText.textContent = 'Extracting from Gmail...';
      statusText.textContent = 'Scanning active Gmail tab...';
      statusDot.className = 'status-indicator-dot';
      hideFeedback();
    } else {
      btnScan.disabled = false;
      if (btnSpinner) btnSpinner.classList.add('hidden');
      if (btnText) btnText.textContent = 'Extract / Refresh Current Email';
    }
  }

  /**
   * Displays clear feedback message below button
   */
  function showFeedback(type, message) {
    if (!refreshFeedback) return;
    if (feedbackTimer) clearTimeout(feedbackTimer);

    refreshFeedback.className = `refresh-feedback ${type}`;
    if (feedbackIcon) feedbackIcon.textContent = type === 'success' ? '✓' : '✕';
    if (feedbackText) feedbackText.textContent = message;
    refreshFeedback.classList.remove('hidden');

    // Auto-dismiss feedback banner after 4.5 seconds
    feedbackTimer = setTimeout(() => {
      hideFeedback();
    }, 4500);
  }

  function hideFeedback() {
    if (refreshFeedback) refreshFeedback.classList.add('hidden');
  }

  /**
   * Formats and updates the last extraction timestamp
   */
  function updateExtractionTimestamp(date = new Date()) {
    if (!lastExtractedTime) return;
    const timeStr = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    lastExtractedTime.textContent = `${timeStr}`;
  }

  /**
   * Request email data from the active tab's content script on popup load
   */
  async function queryActiveTabEmail() {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab) {
        showNoTabState('No active browser tab found.');
        return;
      }

      if (!tab.url || !tab.url.includes('mail.google.com')) {
        showNoTabState('Active tab is not Gmail. Please open mail.google.com.');
        return;
      }

      chrome.tabs.sendMessage(tab.id, { type: 'MAILSHIELD_GET_CURRENT_EMAIL' }, async (response) => {
        if (chrome.runtime.lastError) {
          console.warn('[MailShield AI] Tab message error:', chrome.runtime.lastError.message);
          // Check ephemeral session storage if content script is not yet responding
          try {
            if (chrome.storage && chrome.storage.session) {
              const sessionRes = await chrome.storage.session.get(['lastExtractedEmail']);
              if (sessionRes && sessionRes.lastExtractedEmail && sessionRes.lastExtractedEmail.tabId === tab.id) {
                renderEmailData(sessionRes.lastExtractedEmail, true);
                return;
              }
            }
          } catch (sessionErr) {}

          showDisconnectedState('Gmail tab disconnected. Please refresh the Gmail tab (press F5) to connect.');
          return;
        }

        handleExtractionResponse(response, false);
      });
    } catch (err) {
      console.warn('[MailShield AI] Error querying active tab:', err);
      showDisconnectedState('Could not communicate with Gmail tab. Please refresh the page.');
    }
  }

  /**
   * Force manual trigger of extraction in active tab with loading indicator
   */
  async function triggerTabExtraction() {
    setLoadingState(true);

    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab || !tab.url?.includes('mail.google.com')) {
        setLoadingState(false);
        showNoTabState('Please navigate to Gmail (mail.google.com).');
        showFeedback('error', 'Active tab is not Gmail.');
        return;
      }

      chrome.tabs.sendMessage(tab.id, { type: 'MAILSHIELD_TRIGGER_EXTRACTION' }, (response) => {
        setLoadingState(false);

        if (chrome.runtime.lastError) {
          console.warn('[MailShield AI] Trigger extraction error:', chrome.runtime.lastError.message);
          showDisconnectedState('Gmail tab disconnected. Please refresh the Gmail tab (press F5) to reconnect.');
          showFeedback('error', 'Gmail tab needs refresh (press F5).');
          return;
        }

        handleExtractionResponse(response, true);
      });
    } catch (e) {
      setLoadingState(false);
      showDisconnectedState('Could not communicate with Gmail tab. Please refresh the page.');
      showFeedback('error', 'Communication failure with tab.');
    }
  }

  /**
   * Routes the response into one of the 4 distinct UI states and handles refresh notification
   */
  function handleExtractionResponse(response, isManualTrigger = false) {
    if (!response) {
      showNoMessageOpenState('Waiting for Gmail email view...');
      if (isManualTrigger) showFeedback('error', 'Empty response from Gmail.');
      return;
    }

    if (response.success && response.email) {
      // State 4: Successful extraction
      const currentSignature = `${response.email.id || ''}#${response.email.subject || ''}#${response.email.sender?.address || ''}`;
      const isSameEmail = previousEmailSignature && previousEmailSignature === currentSignature;

      previousEmailSignature = currentSignature;
      updateExtractionTimestamp(new Date());
      renderEmailData(response.email);

      if (isManualTrigger) {
        if (isSameEmail) {
          showFeedback('success', 'Email data refreshed successfully (re-verified live message)');
        } else {
          showFeedback('success', 'Email data extracted successfully');
        }
      }
    } else if (response.error && (response.error.includes('No active email') || response.error.includes('still loading'))) {
      // State 2: No Gmail message currently open
      showNoMessageOpenState('No email is currently open. Click any email in your Gmail inbox to inspect.');
      if (isManualTrigger) {
        showFeedback('error', 'No open email found. Open an email message first.');
      }
    } else {
      // State 3: Extraction failed
      showExtractionFailedState(response.error || 'Unable to extract email metadata.');
      if (isManualTrigger) {
        showFeedback('error', response.error || 'Extraction failed.');
      }
    }
  }

  // --- UI Renderers for the 4 Distinct States ---

  /**
   * State 4: Successful extraction
   */
  function renderEmailData(email, isCached = false) {
    statusDot.className = 'status-indicator-dot active';
    statusText.textContent = isCached ? 'Email Monitored (Cached)' : 'Email Extracted & Monitored';
    statusSubtext.textContent = 'All parameters captured locally for cybersecurity verification.';

    // Populate data safely using textContent (prevent any HTML injection)
    emailSubject.textContent = email.subject || '(No Subject)';
    emailSenderName.textContent = email.sender?.displayName || email.sender?.address || 'Unknown';
    emailSenderAddress.textContent = email.sender?.address ? `<${email.sender.address}>` : '';

    statLinks.textContent = email.links?.length || 0;
    statAttachments.textContent = email.attachments?.length || 0;
    statWords.textContent = email.body?.wordCount || 0;

    // --- Phase 2, 3, 4 Analyzers fallback if securityAnalysis not precomputed ---
    const SenderAnalyzer = window.MailShieldSenderAnalyzer || globalThis.MailShieldSenderAnalyzer;
    const HeaderAnalyzer = window.MailShieldHeaderAnalyzer || globalThis.MailShieldHeaderAnalyzer;
    const UrlAnalyzer = window.MailShieldUrlAnalyzer || globalThis.MailShieldUrlAnalyzer;
    const AttachmentAnalyzer = window.MailShieldAttachmentAnalyzer || globalThis.MailShieldAttachmentAnalyzer;
    const ThreatScoringEngine = window.MailShieldThreatScoringEngine || globalThis.MailShieldThreatScoringEngine;

    const senderAnalysis = email.securityAnalysis?.senderAnalysis ||
      (SenderAnalyzer ? SenderAnalyzer.analyze(email.sender, email.replyTo) : null);

    const headerAuth = email.securityAnalysis?.headerAuthentication ||
      (HeaderAnalyzer ? HeaderAnalyzer.analyze(email.sender?.domain, email.authentication) : null);

    const urlAnalysis = email.securityAnalysis?.urlAnalysis ||
      (UrlAnalyzer ? UrlAnalyzer.analyze(email.links) : null);

    const attachmentAnalysis = email.securityAnalysis?.attachmentAnalysis ||
      (AttachmentAnalyzer ? AttachmentAnalyzer.analyze(email.attachments) : null);

    // --- Phase 5: Threat Scoring Engine & Heuristic Risk Evaluation ---
    // Strictly render the confirmed score from email.securityAnalysis.threatScore.
    // Never compute a speculative or preliminary score with a synthetic tab identity.
    const threatScoreObj = email.securityAnalysis?.threatScore;

    if (threatScoreCard && threatScoreNumber && threatLevelBadge) {
      if (threatScoreObj && typeof threatScoreObj.score === 'number') {
        const score = threatScoreObj.score;
        const category = threatScoreObj.category || 'LOW';
        const catLower = category.toLowerCase();

        threatScoreNumber.textContent = score;
        threatLevelBadge.textContent = `${category} RISK`;
        threatLevelBadge.className = `threat-level-badge ${catLower}`;
        threatScoreCard.className = `threat-score-hero-card ${catLower}`;

        if (threatScoreSummary) {
          threatScoreSummary.textContent = threatScoreObj.explanation || 'Security score based on static heuristic analysis.';
        }

        // SVG circular gauge animation (circumference = 2 * PI * 42 ≈ 263.89)
        if (gaugeFill) {
          const circumference = 264;
          const offset = circumference - (score / 100) * circumference;
          gaugeFill.style.strokeDashoffset = `${offset}`;
        }

        // Breakdown chips for contributing factors
        if (threatScoreBreakdown && threatBreakdownChips) {
          threatBreakdownChips.textContent = '';
          const chips = [];

          if (threatScoreObj.baseFloor > 0) {
            chips.push({ label: `Base Floor: ${threatScoreObj.baseFloor}`, type: 'floor' });
          }
          if (threatScoreObj.vectorScores?.sender > 0) {
            chips.push({ label: `Sender: +${Math.round(threatScoreObj.vectorScores.sender)}`, type: 'vector' });
          }
          if (threatScoreObj.vectorScores?.auth > 0) {
            chips.push({ label: `Auth: +${Math.round(threatScoreObj.vectorScores.auth)}`, type: 'vector' });
          }
          if (threatScoreObj.vectorScores?.urls > 0) {
            chips.push({ label: `URLs: +${Math.round(threatScoreObj.vectorScores.urls)}`, type: 'vector' });
          }
          if (threatScoreObj.vectorScores?.attachments > 0) {
            chips.push({ label: `Attachments: +${Math.round(threatScoreObj.vectorScores.attachments)}`, type: 'vector' });
          }
          if (threatScoreObj.synergyBonus > 0) {
            chips.push({ label: `Correlation Synergy: +${threatScoreObj.synergyBonus}`, type: 'synergy' });
          }

          if (chips.length > 0) {
            chips.forEach(c => {
              const chip = document.createElement('span');
              chip.className = `score-chip ${c.type}`;
              chip.textContent = c.label;
              threatBreakdownChips.appendChild(chip);
            });
            threatScoreBreakdown.classList.remove('hidden');
          } else {
            threatScoreBreakdown.classList.add('hidden');
          }
        }
      } else if (threatScoreObj && threatScoreObj.error) {
        // Controlled failure state: Handshake failed or tab identity unavailable
        threatScoreNumber.textContent = '-';
        threatLevelBadge.textContent = 'UNKNOWN';
        threatLevelBadge.className = 'threat-level-badge medium';
        threatScoreCard.className = 'threat-score-hero-card medium';
        if (threatScoreSummary) threatScoreSummary.textContent = threatScoreObj.explanation || 'Threat score unavailable.';
        if (threatScoreBreakdown) threatScoreBreakdown.classList.add('hidden');
      } else {
        // Pending handshake / awaiting scan state
        threatScoreNumber.textContent = '-';
        threatLevelBadge.textContent = 'PENDING';
        threatLevelBadge.className = 'threat-level-badge low';
        threatScoreCard.className = 'threat-score-hero-card low';
        if (threatScoreSummary) threatScoreSummary.textContent = 'Verifying tab session and computing threat score...';
        if (threatScoreBreakdown) threatScoreBreakdown.classList.add('hidden');
      }
    }

    // --- Phase 2: Sender & Domain Verification Rendering ---
    if (senderStatusPill) {
      if (senderAnalysis) {
        const indicators = senderAnalysis.spoofingIndicators || [];
        if (indicators.length > 0) {
          senderStatusPill.className = 'status-pill warning';
          senderStatusPill.textContent = `⚠️ ${indicators.length} Suspicious Indicator${indicators.length > 1 ? 's' : ''} Detected`;

          if (senderIndicatorsList) {
            senderIndicatorsList.textContent = ''; // clear
            indicators.forEach(ind => {
              const item = document.createElement('div');
              item.className = `indicator-item ${ind.severity.toLowerCase()}`;

              const titleEl = document.createElement('div');
              titleEl.className = `indicator-title ${ind.severity.toLowerCase()}`;
              titleEl.textContent = ind.title;

              const descEl = document.createElement('div');
              descEl.className = 'indicator-desc';
              descEl.textContent = ind.description;

              const evEl = document.createElement('div');
              evEl.className = 'indicator-evidence';
              evEl.textContent = ind.evidence;

              item.appendChild(titleEl);
              item.appendChild(descEl);
              item.appendChild(evEl);
              senderIndicatorsList.appendChild(item);
            });
            senderIndicatorsList.classList.remove('hidden');
          }
        } else if (senderAnalysis.isWellFormed) {
          senderStatusPill.className = 'status-pill safe';
          senderStatusPill.textContent = '✓ Sender Domain Format Standard';
          if (senderIndicatorsList) {
            senderIndicatorsList.textContent = '';
            senderIndicatorsList.classList.add('hidden');
          }
        } else {
          senderStatusPill.className = 'status-pill warning';
          senderStatusPill.textContent = '⚠️ Malformed Sender Format';
          if (senderIndicatorsList) senderIndicatorsList.classList.add('hidden');
        }
      } else {
        senderStatusPill.className = 'status-pill neutral';
        senderStatusPill.textContent = 'Sender Analysis Unavailable';
        if (senderIndicatorsList) senderIndicatorsList.classList.add('hidden');
      }
    }

    // --- Phase 3: URL & Domain Inspection Rendering ---
    if (urlStatusPill) {
      if (urlAnalysis) {
        if (urlCountTotal) urlCountTotal.textContent = urlAnalysis.uniqueLinksCount !== undefined ? urlAnalysis.uniqueLinksCount : urlAnalysis.totalLinks;
        if (urlCountFlagged) urlCountFlagged.textContent = urlAnalysis.flaggedLinksCount !== undefined ? urlAnalysis.flaggedLinksCount : urlAnalysis.suspiciousLinksCount;
        if (urlCountClean) urlCountClean.textContent = urlAnalysis.neutralLinksCount;

        const findings = urlAnalysis.findings || [];

        if (findings.length > 0) {
          if (urlAnalysis.hasCriticalThreat) {
            urlStatusPill.className = 'status-pill fail';
            urlStatusPill.textContent = `🚨 ${findings.length} Critical Risk Link Finding${findings.length > 1 ? 's' : ''}`;
          } else if (urlAnalysis.hasHighSeverityThreat || findings.some(f => f.severity === 'HIGH')) {
            urlStatusPill.className = 'status-pill warning';
            urlStatusPill.textContent = `⚠️ ${findings.length} Suspicious Link Finding${findings.length > 1 ? 's' : ''} Detected`;
          } else if (findings.some(f => f.severity === 'MEDIUM')) {
            urlStatusPill.className = 'status-pill warning';
            urlStatusPill.textContent = `⚠️ ${findings.length} Flagged Link Finding${findings.length > 1 ? 's' : ''} (Review Required)`;
          } else {
            // Only LOW severity findings (e.g. Email Tracking Redirects or URL Shorteners)
            urlStatusPill.className = 'status-pill info';
            urlStatusPill.textContent = `ℹ️ ${findings.length} Flagged Link${findings.length > 1 ? 's' : ''} (Unverified Redirect / Advisory)`;
          }

          if (urlFindingsList) {
            urlFindingsList.textContent = ''; // clear

            // Group repetitive tracking findings for clean presentation while preserving internal evidence
            const displayFindings = UrlAnalyzer && typeof UrlAnalyzer.groupFindingsForDisplay === 'function'
              ? UrlAnalyzer.groupFindingsForDisplay(findings)
              : findings;

            displayFindings.forEach(finding => {
              const item = document.createElement('div');
              item.className = `indicator-item ${finding.severity.toLowerCase()}`;

              const titleEl = document.createElement('div');
              titleEl.className = `indicator-title ${finding.severity.toLowerCase()}`;

              const titleSpan = document.createElement('span');
              titleSpan.textContent = finding.threatTitle;

              const badgeSpan = document.createElement('span');
              badgeSpan.className = `severity-tag ${finding.severity.toLowerCase()}`;
              badgeSpan.textContent = finding.severity;

              titleEl.appendChild(titleSpan);
              titleEl.appendChild(badgeSpan);

              const descEl = document.createElement('div');
              descEl.className = 'indicator-desc';
              descEl.textContent = finding.explanation;

              const evEl = document.createElement('div');
              evEl.className = 'indicator-evidence';
              evEl.textContent = finding.evidence;

              const origUrlEl = document.createElement('div');
              origUrlEl.className = 'indicator-orig-url';
              if (finding.isGrouped && finding.count > 1) {
                origUrlEl.textContent = `Sample: ${finding.sampleUrl} (+${finding.count - 1} more tracking link${finding.count > 2 ? 's' : ''})`;
              } else {
                origUrlEl.textContent = `Original: ${finding.originalUrl}`;
              }

              item.appendChild(titleEl);
              item.appendChild(descEl);
              item.appendChild(evEl);
              item.appendChild(origUrlEl);

              urlFindingsList.appendChild(item);
            });
            urlFindingsList.classList.remove('hidden');
          }
        } else if (urlAnalysis.totalLinks > 0) {
          // Rule of Non-Assumption: Never claim "Safe". State "No suspicious indicators detected".
          urlStatusPill.className = 'status-pill safe';
          urlStatusPill.textContent = `✓ No Suspicious Indicators Detected (${urlAnalysis.totalLinks} links)`;
          if (urlFindingsList) {
            urlFindingsList.textContent = '';
            urlFindingsList.classList.add('hidden');
          }
        } else {
          urlStatusPill.className = 'status-pill neutral';
          urlStatusPill.textContent = 'No Hyperlinks Detected';
          if (urlFindingsList) {
            urlFindingsList.textContent = '';
            urlFindingsList.classList.add('hidden');
          }
        }
      } else {
        urlStatusPill.className = 'status-pill neutral';
        urlStatusPill.textContent = 'URL Inspection Unavailable';
        if (urlFindingsList) urlFindingsList.classList.add('hidden');
      }
    }

    // --- Phase 4: Attachment Risk Analysis Rendering ---
    if (attachmentStatusPill) {
      if (attachmentAnalysis) {
        if (attachmentCountTotal) attachmentCountTotal.textContent = attachmentAnalysis.totalAttachments;
        if (attachmentCountFlagged) attachmentCountFlagged.textContent = attachmentAnalysis.flaggedAttachmentsCount;
        if (attachmentCountClean) attachmentCountClean.textContent = attachmentAnalysis.neutralAttachmentsCount;

        const attFindings = attachmentAnalysis.findings || [];

        if (attFindings.length > 0) {
          if (attachmentAnalysis.hasCriticalThreat) {
            attachmentStatusPill.className = 'status-pill fail';
            attachmentStatusPill.textContent = `🚨 ${attFindings.length} Critical Risk Attachment Finding${attFindings.length > 1 ? 's' : ''}`;
          } else if (attachmentAnalysis.hasHighSeverityThreat || attFindings.some(f => f.severity === 'HIGH')) {
            attachmentStatusPill.className = 'status-pill warning';
            attachmentStatusPill.textContent = `⚠️ ${attFindings.length} High Risk Attachment Finding${attFindings.length > 1 ? 's' : ''}`;
          } else if (attFindings.some(f => f.id === 'RULE_ENCRYPTED_ATTACHMENT')) {
            attachmentStatusPill.className = 'status-pill warning';
            const encCount = attFindings.filter(f => f.id === 'RULE_ENCRYPTED_ATTACHMENT').length;
            attachmentStatusPill.textContent = `⚠️ Scan Status: Unknown / Cannot Verify (${encCount} Encrypted Attachment${encCount > 1 ? 's' : ''})`;
          } else {
            attachmentStatusPill.className = 'status-pill warning';
            attachmentStatusPill.textContent = `⚠️ ${attFindings.length} Flagged Attachment${attFindings.length > 1 ? 's' : ''} (Review Required)`;
          }

          if (attachmentFindingsList) {
            attachmentFindingsList.textContent = ''; // clear

            attFindings.forEach(finding => {
              const item = document.createElement('div');
              item.className = `indicator-item ${finding.severity.toLowerCase()}`;

              const titleEl = document.createElement('div');
              titleEl.className = `indicator-title ${finding.severity.toLowerCase()}`;

              const titleSpan = document.createElement('span');
              titleSpan.textContent = finding.threatTitle;

              const badgeSpan = document.createElement('span');
              badgeSpan.className = `severity-tag ${finding.severity.toLowerCase()}`;
              badgeSpan.textContent = finding.severity;

              titleEl.appendChild(titleSpan);
              titleEl.appendChild(badgeSpan);

              const descEl = document.createElement('div');
              descEl.className = 'indicator-desc';
              descEl.textContent = finding.explanation;

              const evEl = document.createElement('div');
              evEl.className = 'indicator-evidence';
              evEl.textContent = finding.evidence;

              const fileEl = document.createElement('div');
              fileEl.className = 'indicator-orig-filename';
              fileEl.textContent = `File: ${finding.filename}`;

              item.appendChild(titleEl);
              item.appendChild(descEl);
              item.appendChild(evEl);
              item.appendChild(fileEl);

              if (finding.scanStatus === 'UNKNOWN_CANNOT_VERIFY') {
                const scanStatusEl = document.createElement('div');
                scanStatusEl.className = 'indicator-orig-filename';
                scanStatusEl.textContent = 'Scan Status: Unknown / Cannot Verify (Metadata-only inspection; content unscanned)';
                item.appendChild(scanStatusEl);
              }

              attachmentFindingsList.appendChild(item);
            });
            attachmentFindingsList.classList.remove('hidden');
          }
        } else if (attachmentAnalysis.totalAttachments > 0) {
          // Condition 6: Never classify an unverified attachment as SAFE or CLEAN
          const hasUnverifiedWarning = email.extractionMetadata?.warnings?.some(w =>
            /encrypted attachment|can'?t be scanned|unverified/i.test(w)
          ) || email.attachments?.some(a => a.isAmbiguousBanner);

          if (hasUnverifiedWarning) {
            attachmentStatusPill.className = 'status-pill warning';
            attachmentStatusPill.textContent = '⚠️ Scan Status: Unknown / Cannot Verify (Unverified Attachment Warning in Message)';
            if (attachmentFindingsList) {
              attachmentFindingsList.textContent = '';
              const unverifiedItem = document.createElement('div');
              unverifiedItem.className = 'indicator-item medium';

              const titleEl = document.createElement('div');
              titleEl.className = 'indicator-title medium';
              const titleSpan = document.createElement('span');
              titleSpan.textContent = 'Unverified Attachment Warning Present (Ambiguous Association)';
              const badgeSpan = document.createElement('span');
              badgeSpan.className = 'severity-tag medium';
              badgeSpan.textContent = 'ADVISORY';
              titleEl.appendChild(titleSpan);
              titleEl.appendChild(badgeSpan);

              const descEl = document.createElement('div');
              descEl.className = 'indicator-desc';
              descEl.textContent = 'Gmail displayed an encrypted / unscannable attachment warning for this email view, but multiple attachments are present and the specific file cannot be definitively identified. Never treat unverified attachments as safe.';

              const scanStatusEl = document.createElement('div');
              scanStatusEl.className = 'indicator-orig-filename';
              scanStatusEl.textContent = 'Scan Status: Unknown / Cannot Verify (Unverified content in active view)';

              unverifiedItem.appendChild(titleEl);
              unverifiedItem.appendChild(descEl);
              unverifiedItem.appendChild(scanStatusEl);

              attachmentFindingsList.appendChild(unverifiedItem);
              attachmentFindingsList.classList.remove('hidden');
            }
          } else {
            // Rule of Non-Assumption: Never claim "100% Virus-Free" or "Safe". State "No Suspicious Indicators Detected".
            attachmentStatusPill.className = 'status-pill safe';
            attachmentStatusPill.textContent = `✓ No Suspicious Indicators Detected (${attachmentAnalysis.totalAttachments} attachment${attachmentAnalysis.totalAttachments > 1 ? 's' : ''})`;
            if (attachmentFindingsList) {
              attachmentFindingsList.textContent = '';
              attachmentFindingsList.classList.add('hidden');
            }
          }
        } else {
          attachmentStatusPill.className = 'status-pill neutral';
          attachmentStatusPill.textContent = 'No Attachments Detected';
          if (attachmentFindingsList) {
            attachmentFindingsList.textContent = '';
            attachmentFindingsList.classList.add('hidden');
          }
        }
      } else {
        attachmentStatusPill.className = 'status-pill neutral';
        attachmentStatusPill.textContent = 'Attachment Inspection Unavailable';
        if (attachmentFindingsList) attachmentFindingsList.classList.add('hidden');
      }
    }

    // --- Phase 6: Body Content & Credential Integrity Rendering ---
    const bodyAnalysis = email.securityAnalysis?.bodyAnalysis || email.bodyAnalysis;
    if (bodyStatusPill) {
      if (bodyAnalysis) {
        const bodyFindings = bodyAnalysis.findings || [];
        const isPartial = bodyAnalysis.status === 'PARTIAL' || bodyAnalysis.isTruncated;

        if (bodyFindings.length > 0) {
          bodyStatusPill.className = 'status-pill warning';
          bodyStatusPill.textContent = `⚠️ ${bodyFindings.length} Credential Directive${bodyFindings.length > 1 ? 's' : ''} Detected${isPartial ? ' (Partial Scan)' : ''}`;

          if (bodyFindingsList) {
            bodyFindingsList.textContent = ''; // clear
            bodyFindings.forEach(finding => {
              const item = document.createElement('div');
              item.className = `indicator-item ${finding.severity ? finding.severity.toLowerCase() : 'medium'}`;

              const titleEl = document.createElement('div');
              titleEl.className = `indicator-title ${finding.severity ? finding.severity.toLowerCase() : 'medium'}`;

              const titleSpan = document.createElement('span');
              titleSpan.textContent = finding.title || 'Credential Solicitation Directive Detected';

              const badgeSpan = document.createElement('span');
              badgeSpan.className = `severity-tag ${finding.severity ? finding.severity.toLowerCase() : 'medium'}`;
              badgeSpan.textContent = finding.severity || 'MEDIUM';

              titleEl.appendChild(titleSpan);
              titleEl.appendChild(badgeSpan);

              const descEl = document.createElement('div');
              descEl.className = 'indicator-desc';
              descEl.textContent = finding.description || '';

              const evEl = document.createElement('div');
              evEl.className = 'indicator-evidence';
              evEl.textContent = finding.evidence || finding.contextExcerpt || '';

              item.appendChild(titleEl);
              item.appendChild(descEl);
              item.appendChild(evEl);

              if (finding.headNoun) {
                const targetEl = document.createElement('div');
                targetEl.className = 'indicator-orig-filename';
                targetEl.textContent = `Target: ${finding.headNoun}${finding.actionVerb ? ` | Action: ${finding.actionVerb}` : ''}${finding.isAnaphoric ? ' (Anaphoric CTA)' : ''}`;
                item.appendChild(targetEl);
              }

              bodyFindingsList.appendChild(item);
            });
            bodyFindingsList.classList.remove('hidden');
          }
        } else if (bodyAnalysis.status === 'PARTIAL') {
          bodyStatusPill.className = 'status-pill info';
          bodyStatusPill.textContent = 'ℹ️ Partial Body Inspection (Scanned first 50,000 characters)';
          if (bodyFindingsList) {
            bodyFindingsList.textContent = '';
            bodyFindingsList.classList.add('hidden');
          }
        } else if (bodyAnalysis.status === 'SUCCESS') {
          bodyStatusPill.className = 'status-pill safe';
          bodyStatusPill.textContent = '✓ No Credential Directives Detected';
          if (bodyFindingsList) {
            bodyFindingsList.textContent = '';
            bodyFindingsList.classList.add('hidden');
          }
        } else {
          bodyStatusPill.className = 'status-pill neutral';
          bodyStatusPill.textContent = 'Body Inspection Unavailable';
          if (bodyFindingsList) {
            bodyFindingsList.textContent = '';
            bodyFindingsList.classList.add('hidden');
          }
        }
      } else {
        bodyStatusPill.className = 'status-pill neutral';
        bodyStatusPill.textContent = 'Body Inspection Unavailable';
        if (bodyFindingsList) bodyFindingsList.classList.add('hidden');
      }
    }

    // --- Phase 2: Header Authentication Badges (SPF / DKIM / DMARC) ---
    if (headerAuth) {
      // SPF
      if (badgeSpf && spfVal) {
        if (headerAuth.spfStatus === 'ALIGNED') {
          badgeSpf.className = 'auth-badge pass';
          spfVal.textContent = 'ALIGNED';
        } else if (headerAuth.spfStatus === 'MISALIGNED') {
          badgeSpf.className = 'auth-badge fail';
          spfVal.textContent = 'MISALIGNED';
        } else {
          badgeSpf.className = 'auth-badge neutral';
          spfVal.textContent = 'UNAVAILABLE';
        }
      }

      // DKIM
      if (badgeDkim && dkimVal) {
        if (headerAuth.dkimStatus === 'ALIGNED') {
          badgeDkim.className = 'auth-badge pass';
          dkimVal.textContent = 'ALIGNED';
        } else if (headerAuth.dkimStatus === 'THIRD_PARTY_SIGNATURE') {
          badgeDkim.className = 'auth-badge warning';
          dkimVal.textContent = 'THIRD-PARTY';
        } else if (headerAuth.dkimStatus === 'MISALIGNED') {
          badgeDkim.className = 'auth-badge fail';
          dkimVal.textContent = 'MISALIGNED';
        } else {
          badgeDkim.className = 'auth-badge neutral';
          dkimVal.textContent = 'UNAVAILABLE';
        }
      }

      // DMARC
      if (badgeDmarc && dmarcVal) {
        if (headerAuth.dmarcStatus === 'PASS') {
          badgeDmarc.className = 'auth-badge pass';
          dmarcVal.textContent = 'PASS';
        } else if (headerAuth.dmarcStatus === 'FAIL') {
          badgeDmarc.className = 'auth-badge fail';
          dmarcVal.textContent = 'FAIL';
        } else {
          badgeDmarc.className = 'auth-badge neutral';
          dmarcVal.textContent = 'UNAVAILABLE';
        }
      }

      if (authEvidenceNotes) {
        const notes = headerAuth.evidence?.notes || [];
        if (notes.length > 0) {
          authEvidenceNotes.textContent = notes[0];
        } else {
          authEvidenceNotes.textContent = 'Authenticated via extracted headers. Unavailable headers are never assumed safe.';
        }
      }
    }

    emailView.classList.remove('hidden');
  }

  /**
   * State 1: Content script disconnected
   */
  function showDisconnectedState(msg) {
    statusDot.className = 'status-indicator-dot warning';
    statusText.textContent = 'Gmail Disconnected';
    statusSubtext.textContent = msg;
    emailView.classList.add('hidden');
  }

  /**
   * State 2: No Gmail message currently open
   */
  function showNoMessageOpenState(msg) {
    statusDot.className = 'status-indicator-dot idle';
    statusText.textContent = 'No Message Open';
    statusSubtext.textContent = msg;
    emailView.classList.add('hidden');
  }

  /**
   * State 3: Extraction failed
   */
  function showExtractionFailedState(msg) {
    statusDot.className = 'status-indicator-dot warning';
    statusText.textContent = 'Extraction Incomplete';
    statusSubtext.textContent = msg;
    emailView.classList.add('hidden');
  }

  function showNoTabState(msg) {
    statusDot.className = 'status-indicator-dot idle';
    statusText.textContent = 'Gmail Not Active';
    statusSubtext.textContent = msg;
    emailView.classList.add('hidden');
  }

  // Expose renderer and theme helpers for UI test harnesses
  window.MailShieldRenderEmail = renderEmailData;
  window.MailShieldTheme = {
    getTheme: getActiveTheme,
    setTheme,
    restoreSavedTheme
  };
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initPopup);
} else {
  initPopup();
}
