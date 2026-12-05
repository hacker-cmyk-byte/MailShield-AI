/**
 * MailShield AI - Content Script Coordinator
 * Injected strictly into https://mail.google.com/*
 * Orchestrates DOM observation, email extraction, UI banner injection, and background communication.
 */

(function () {
  'use strict';

  console.log('[MailShield AI] Content script loaded on Gmail.');

  let currentExtractedEmail = null;
  let inFlightAnalysisPromise = null;
  let inFlightGeneration = 0;
  let inFlightEmail = null;
  let inFlightContainer = null;
  let activeExtractionGeneration = 0;
  let extractor = null;
  let observer = null;
  let initAttempts = 0;
  const MAX_INIT_ATTEMPTS = 15;

  // CRITICAL: Register message listener immediately so Chrome never encounters "Receiving end does not exist"
  if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage && typeof chrome.runtime.onMessage.addListener === 'function') {
    chrome.runtime.onMessage.addListener(handleExtensionMessage);
  }

  /**
   * Safe module initialization with automatic retry
   */
  function init() {
    initAttempts++;
    try {
      const ExtractorClass = window.MailShieldGmailExtractor || globalThis.MailShieldGmailExtractor;
      const ObserverClass = window.MailShieldDOMObserver || globalThis.MailShieldDOMObserver;

      if (!ExtractorClass || !ObserverClass) {
        if (initAttempts <= MAX_INIT_ATTEMPTS) {
          setTimeout(init, 200);
        } else {
          console.warn('[MailShield AI] Core modules initialization timed out after retries.');
        }
        return;
      }

      if (!extractor) {
        extractor = new ExtractorClass(document);
      }

      if (!observer) {
        observer = new ObserverClass(handleEmailDetected, { debounceMs: 350 });
        observer.start();
      }

      console.log('[MailShield AI] Core modules ready. DOM Observer active.');
      // Initial extraction check
      extractAndNotify();
    } catch (err) {
      console.error('[MailShield AI] Initialization error:', err);
    }
  }

  /**
   * Callback fired by DOM observer when an open email view is detected or switched
   */
  function handleEmailDetected() {
    console.log('[MailShield AI] Email view detected or switched, extracting data...');
    extractAndNotify();
  }

  /**
   * Extracts the email and dispatches to background/popup.
   * Returns a Promise resolving to the extraction result with completed threat score.
   * @param {boolean} forceRefresh - If true, forces re-extraction even if already analyzed.
   * @returns {Promise<object|null>}
   */
  function extractAndNotify(forceRefresh = false) {
    if (!extractor) {
      const ExtractorClass = window.MailShieldGmailExtractor || globalThis.MailShieldGmailExtractor;
      if (ExtractorClass) extractor = new ExtractorClass(document);
    }
    if (!extractor) return Promise.resolve(null);

    // Identify active DOM container
    const activeContainer = extractor._findActiveEmailContainer ? extractor._findActiveEmailContainer() : null;
    const activeMsgId = (activeContainer && extractor._extractMessageId) ? extractor._extractMessageId(activeContainer) : null;

    // Deduplicate concurrent extractions if an analysis is already in flight for the SAME active email and container
    if (!forceRefresh && inFlightAnalysisPromise) {
      if (activeContainer && inFlightContainer === activeContainer && inFlightEmail && inFlightEmail.id === activeMsgId) {
        return inFlightAnalysisPromise;
      }
      // If activeContainer or activeMsgId is different, do NOT reuse inFlightAnalysisPromise!
    }

    const result = extractor.extractCurrentEmail();
    if (result && result.success && result.email) {
      // If we already have a completed threat score for this exact email & container and not forcing refresh,
      // return it immediately without clobbering or re-requesting sequences.
      if (!forceRefresh && currentExtractedEmail && currentExtractedEmail.id === result.email.id && 
          inFlightContainer === activeContainer && currentExtractedEmail.securityAnalysis?.threatScore) {
        return Promise.resolve({
          success: true,
          email: currentExtractedEmail,
          error: null
        });
      }

      // Establish new extraction generation and capture active email instance locally
      const currentGeneration = ++activeExtractionGeneration;
      const activeEmailInstance = result.email;
      currentExtractedEmail = activeEmailInstance;
      inFlightGeneration = currentGeneration;
      inFlightEmail = activeEmailInstance;
      inFlightContainer = activeContainer;

      // Phase 2, 3 & 4: Execute Sender, Header, URL & Attachment Security Analyzers
      let partialSecurityAnalysis = null;
      try {
        const SenderAnalyzer = window.MailShieldSenderAnalyzer || globalThis.MailShieldSenderAnalyzer;
        const HeaderAnalyzer = window.MailShieldHeaderAnalyzer || globalThis.MailShieldHeaderAnalyzer;
        const UrlAnalyzer = window.MailShieldUrlAnalyzer || globalThis.MailShieldUrlAnalyzer;
        const AttachmentAnalyzer = window.MailShieldAttachmentAnalyzer || globalThis.MailShieldAttachmentAnalyzer;
        const BodyAnalyzer = window.MailShieldBodyAnalyzer || globalThis.MailShieldBodyAnalyzer;

        const senderAnalysis = SenderAnalyzer ? SenderAnalyzer.analyze(activeEmailInstance.sender, activeEmailInstance.replyTo) : null;
        const headerAuthentication = HeaderAnalyzer ? HeaderAnalyzer.analyze(activeEmailInstance.sender?.domain, activeEmailInstance.authentication) : null;
        const urlAnalysis = UrlAnalyzer ? UrlAnalyzer.analyze(activeEmailInstance.links) : null;
        const attachmentAnalysis = AttachmentAnalyzer ? AttachmentAnalyzer.analyze(activeEmailInstance.attachments) : null;
        const isBodyExtracted = !!(activeEmailInstance.body && activeEmailInstance.body.isExtracted !== false);
        const bodyAnalysis = BodyAnalyzer ? BodyAnalyzer.analyze(activeEmailInstance.body?.text, {
          emailBodyHtml: activeEmailInstance.body?.html,
          isExtracted: isBodyExtracted,
          analysisId: 'pending'
        }) : null;

        partialSecurityAnalysis = {
          senderAnalysis,
          headerAuthentication,
          urlAnalysis,
          attachmentAnalysis,
          bodyAnalysis
        };

        // Phase 5: Threat Scoring Engine & Heuristic Risk Evaluation
        // Strict Architectural Gating: Do NOT calculate threat score or generate FindingInstanceIDs
        // before a successful service-worker tab-context handshake confirms tabId and analysisSeq.
        activeEmailInstance.securityAnalysis = {
          ...partialSecurityAnalysis,
          threatScore: null // Strictly uncalculated pending confirmed handshake
        };
      } catch (analysisErr) {
        console.warn('[MailShield AI] Security analysis non-fatal warning:', analysisErr);
      }

      console.log('[MailShield AI] Email successfully extracted & analyzed:', {
        messageId: activeEmailInstance.id || 'unknown',
        hasSubject: !!activeEmailInstance.subject,
        linksCount: activeEmailInstance.links?.length || 0,
        attachmentsCount: activeEmailInstance.attachments?.length || 0,
        senderIndicators: activeEmailInstance.securityAnalysis?.senderAnalysis?.totalIndicators || 0
      });

      // Inject initial banner into Gmail UI while awaiting handshake
      injectSecurityBanner(activeEmailInstance);

      const ThreatScoringEngine = window.MailShieldThreatScoringEngine || globalThis.MailShieldThreatScoringEngine;

      // Create managed promise for the service worker handshake and scoring completion
      let managedPromise;
      managedPromise = new Promise((resolve) => {
        if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage && ThreatScoringEngine && partialSecurityAnalysis) {
          chrome.runtime.sendMessage({ type: 'MAILSHIELD_GET_TAB_CONTEXT' }, (resp) => {
            // Guard 1: Monotonic generation validation
            if (currentGeneration !== activeExtractionGeneration) {
              console.log('[MailShield AI] Dropping stale analysis handshake for generation:', currentGeneration);
              resolve({ success: false, aborted: true, error: 'STALE_GENERATION' });
              return;
            }

            // Guard 2: Object identity validation
            if (currentExtractedEmail !== activeEmailInstance) {
              console.log('[MailShield AI] Active email instance switched. Dropping stale callback.');
              resolve({ success: false, aborted: true, error: 'EMAIL_INSTANCE_CHANGED' });
              return;
            }

            try {
              if (resp && resp.success && typeof resp.tabId === 'number' && Number.isInteger(resp.tabId) && resp.tabId >= 0 && typeof resp.analysisSeq === 'number') {
                const stableMsgKey = activeEmailInstance.id ? `msg${activeEmailInstance.id}` : 'msg0';
                const confirmedAnalysisId = `anl_tab_${resp.tabId}_${stableMsgKey}_seq${resp.analysisSeq}`;

                activeEmailInstance.securityAnalysis.threatScore = ThreatScoringEngine.calculateThreatScore(
                  partialSecurityAnalysis, confirmedAnalysisId
                );

                // Synchronize authoritative findingInstanceId onto bodyAnalysis.findings safely
                synchronizeBodyFindingIds(
                  activeEmailInstance.securityAnalysis.bodyAnalysis,
                  activeEmailInstance.securityAnalysis.threatScore,
                  confirmedAnalysisId
                );
              } else {
                // Controlled failure: If handshake fails or tab identity cannot be verified,
                // halt Phase 5 scoring. Never fall back to a shared or synthetic tab identity.
                console.warn('[MailShield AI] Tab context handshake failed. Threat scoring halted:', resp?.error || 'Unknown error');
                activeEmailInstance.securityAnalysis.threatScore = {
                  score: null,
                  category: 'UNKNOWN',
                  error: 'TAB_CONTEXT_HANDSHAKE_FAILED',
                  explanation: 'Threat score unavailable: could not verify browser tab identity.'
                };
              }
            } catch (calcErr) {
              console.warn('[MailShield AI] Threat scoring calculation error:', calcErr);
              activeEmailInstance.securityAnalysis.threatScore = {
                score: null,
                category: 'UNKNOWN',
                error: 'SCORING_CALCULATION_ERROR',
                explanation: 'Threat score calculation encountered an internal error.'
              };
            }

            // Guard 3: Revalidate generation and object identity before any asynchronous side effects
            if (currentGeneration !== activeExtractionGeneration || currentExtractedEmail !== activeEmailInstance) {
              console.log('[MailShield AI] Active email changed during score settlement. Aborting side effects.');
              resolve({ success: false, aborted: true });
              return;
            }

            // Side effect 1: Background dispatch (sanitize raw body to prevent persistence)
            try {
              const emailPayload = activeEmailInstance.toJSON ? activeEmailInstance.toJSON() : activeEmailInstance;
              const sanitizedPayload = { ...emailPayload };
              if (sanitizedPayload.body && typeof sanitizedPayload.body === 'object') {
                sanitizedPayload.body = {
                  wordCount: typeof sanitizedPayload.body.wordCount === 'number' ? sanitizedPayload.body.wordCount : 0,
                  characterCount: typeof sanitizedPayload.body.characterCount === 'number' ? sanitizedPayload.body.characterCount : 0,
                  hasHtml: !!sanitizedPayload.body.hasHtml,
                  isExtracted: !!sanitizedPayload.body.isExtracted
                };
              }
              delete sanitizedPayload.rawBody;
              delete sanitizedPayload.bodyText;
              delete sanitizedPayload.bodyHtml;

              chrome.runtime.sendMessage({
                type: 'MAILSHIELD_EMAIL_EXTRACTED',
                payload: sanitizedPayload
              });
            } catch (e) {}

            // Side effect 2: Popup broadcast
            try {
              chrome.runtime.sendMessage({
                type: 'MAILSHIELD_THREAT_SCORE_UPDATED',
                payload: {
                  threatScore: activeEmailInstance.securityAnalysis.threatScore,
                  email: activeEmailInstance.toJSON ? activeEmailInstance.toJSON() : activeEmailInstance
                }
              });
            } catch (e) {}

            // Side effect 3: Gmail security banner injection
            injectSecurityBanner(activeEmailInstance);

            // Cleanup in-flight promise reference safely (exact reference comparison)
            if (inFlightAnalysisPromise === managedPromise) {
              inFlightAnalysisPromise = null;
              inFlightEmail = null;
              inFlightContainer = null;
            }

            resolve({
              success: true,
              email: activeEmailInstance,
              error: null
            });
          });
        } else {
          // If extension messaging or scoring engine is unavailable
          if (activeEmailInstance && activeEmailInstance.securityAnalysis) {
            activeEmailInstance.securityAnalysis.threatScore = {
              score: null,
              category: 'UNKNOWN',
              error: 'TAB_CONTEXT_HANDSHAKE_FAILED',
              explanation: 'Threat score unavailable: extension messaging context missing.'
            };
          }
          if (inFlightAnalysisPromise === managedPromise) {
            inFlightAnalysisPromise = null;
            inFlightEmail = null;
            inFlightContainer = null;
          }
          resolve({
            success: false,
            email: activeEmailInstance,
            error: 'HANDSHAKE_CONTEXT_MISSING'
          });
        }
      });

      inFlightAnalysisPromise = managedPromise;
      return managedPromise;
    } else {
      currentExtractedEmail = null;
      inFlightAnalysisPromise = null;
      inFlightEmail = null;
      inFlightContainer = null;
      // Remove any banner if user navigated back to inbox list view
      document.querySelectorAll('.mailshield-banner').forEach(b => b.remove());
      return Promise.resolve(result || { success: false, email: null, error: 'No active email found.' });
    }
  }

  /**
   * Safely synchronizes authoritative FindingInstanceIDs from threatScore onto bodyAnalysis findings.
   * Replaces placeholder 'pending' IDs using exact rule, entity, and occurrence matching against threatScore.
   */
  function synchronizeBodyFindingIds(bodyAnalysis, threatScore, confirmedAnalysisId) {
    if (!bodyAnalysis || !Array.isArray(bodyAnalysis.findings) || !threatScore || !Array.isArray(threatScore.findings)) {
      return;
    }

    // Index scored body findings by their authoritative findingInstanceId
    const scoredBodyFindingMap = new Map();
    threatScore.findings.forEach(sf => {
      if (sf.vector === 'body' && sf.findingInstanceId) {
        scoredBodyFindingMap.set(sf.findingInstanceId, sf);
      }
    });

    bodyAnalysis.findings.forEach(rawFinding => {
      if (rawFinding && typeof rawFinding.findingInstanceId === 'string' && rawFinding.findingInstanceId.startsWith('pending_')) {
        const candidateId = rawFinding.findingInstanceId.replace(/^pending_/, `${confirmedAnalysisId}_`);
        if (scoredBodyFindingMap.has(candidateId)) {
          rawFinding.findingInstanceId = candidateId;
        }
      }
    });

    if (bodyAnalysis.analysisId === 'pending') {
      bodyAnalysis.analysisId = confirmedAnalysisId;
    }
  }

  /**
   * Safely inject discrete MailShield status banner into Gmail active message container
   * Uses Element.prototype.prepend to eliminate insertBefore NotFoundError exceptions.
   */
  function injectSecurityBanner(email) {
    if (!email) return;

    const bodyEl = document.querySelector('div.a3s');
    if (!bodyEl) return;

    // Locate the enclosing message container
    const activeContainer = bodyEl.closest('div.adn, div[role="listitem"], div[data-message-id], div.gs, div.h7') || bodyEl.parentElement;
    if (!activeContainer) return;

    // Remove any stale banners across the document that are not inside this active container
    document.querySelectorAll('.mailshield-banner').forEach(b => {
      if (!activeContainer.contains(b)) b.remove();
    });

    // Check if banner already exists in this container
    let existingBanner = activeContainer.querySelector('.mailshield-banner');
    if (!existingBanner) {
      existingBanner = document.createElement('div');
      existingBanner.className = 'mailshield-banner';

      // DEFENSIVE INSERTION: prepend to activeContainer is atomic and never throws NotFoundError
      try {
        activeContainer.prepend(existingBanner);
      } catch (err) {
        try {
          if (bodyEl.parentElement) {
            bodyEl.parentElement.insertBefore(existingBanner, bodyEl);
          } else {
            activeContainer.appendChild(existingBanner);
          }
        } catch (innerErr) {
          console.warn('[MailShield AI] Banner insertion notice:', innerErr.message);
          return;
        }
      }
    }

    const linksCount = email.links ? email.links.length : 0;
    const attachCount = email.attachments ? email.attachments.length : 0;

    // Safe DOM creation (no unsanitized innerHTML)
    existingBanner.textContent = ''; // clear

    const header = document.createElement('div');
    header.className = 'mailshield-banner-header';

    const title = document.createElement('span');
    title.className = 'mailshield-title';
    title.textContent = '🛡️ MAILSHIELD AI';

    const statusTag = document.createElement('span');
    statusTag.className = 'mailshield-status-tag';
    statusTag.textContent = 'Extracted & Monitored';

    header.appendChild(title);
    header.appendChild(statusTag);

    const details = document.createElement('div');
    details.className = 'mailshield-banner-details';

    const linksStat = document.createElement('div');
    linksStat.className = 'mailshield-stat-item';
    linksStat.textContent = `Links: ${linksCount}`;

    const attachStat = document.createElement('div');
    attachStat.className = 'mailshield-stat-item';
    attachStat.textContent = `Attachments: ${attachCount}`;

    const refreshBtn = document.createElement('button');
    refreshBtn.className = 'mailshield-scan-btn';
    refreshBtn.textContent = 'Re-Scan';
    refreshBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      extractAndNotify();
    });

    details.appendChild(linksStat);
    details.appendChild(attachStat);
    details.appendChild(refreshBtn);

    existingBanner.appendChild(header);
    existingBanner.appendChild(details);
  }

  /**
   * Handle incoming messages from popup or background.
   * Returns true when asynchronous response (via sendResponse) is required.
   */
  function handleExtensionMessage(message, sender, sendResponse) {
    if (!message || !message.type) {
      sendResponse({ success: false, error: 'Empty message' });
      return false;
    }

    // Lazy initialization of extractor if not yet ready
    if (!extractor) {
      const ExtractorClass = window.MailShieldGmailExtractor || globalThis.MailShieldGmailExtractor;
      if (ExtractorClass) extractor = new ExtractorClass(document);
    }

    if (message.type === 'MAILSHIELD_GET_CURRENT_EMAIL') {
      try {
        if (!extractor) {
          sendResponse({
            success: false,
            email: null,
            error: 'MailShield is initializing. Please try again in a moment.'
          });
          return false;
        }

        // Fast synchronous path: If already analyzed with confirmed threat score and no in-flight work
        if (currentExtractedEmail && currentExtractedEmail.securityAnalysis?.threatScore && !inFlightAnalysisPromise) {
          sendResponse({
            success: true,
            email: currentExtractedEmail.toJSON ? currentExtractedEmail.toJSON() : currentExtractedEmail,
            error: null
          });
          return false;
        }

        // Asynchronous path: Await extraction and threat scoring completion
        extractAndNotify(false)
          .then((result) => {
            sendResponse({
              success: !!(result && result.success),
              email: currentExtractedEmail ? (currentExtractedEmail.toJSON ? currentExtractedEmail.toJSON() : currentExtractedEmail) : null,
              error: result ? result.error : 'No active email found.'
            });
          })
          .catch((err) => {
            sendResponse({ success: false, email: null, error: err.message });
          });
        return true; // Keep message channel open for asynchronous sendResponse
      } catch (err) {
        sendResponse({ success: false, email: null, error: err.message });
        return false;
      }
    }

    if (message.type === 'MAILSHIELD_TRIGGER_EXTRACTION') {
      try {
        if (!extractor) {
          sendResponse({
            success: false,
            email: null,
            error: 'MailShield is initializing. Please try again in a moment.'
          });
          return false;
        }

        // Force fresh re-extraction and re-scoring
        extractAndNotify(true)
          .then((result) => {
            sendResponse(result || { success: false, error: 'Extraction returned empty result' });
          })
          .catch((err) => {
            sendResponse({ success: false, email: null, error: err.message });
          });
        return true; // Keep message channel open for asynchronous sendResponse
      } catch (err) {
        sendResponse({ success: false, email: null, error: err.message });
        return false;
      }
    }

    sendResponse({ error: 'Unhandled message type' });
    return false;
  }

  // Export internal helpers for testing harness
  if (typeof window !== 'undefined') {
    window.MailShieldContent = {
      synchronizeBodyFindingIds
    };
  }

  // Self-execute init
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
