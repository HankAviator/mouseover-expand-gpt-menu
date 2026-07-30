// ==UserScript==
// @name         ChatGPT Hover Sidebar Drawer
// @namespace    https://github.com/HankAviator/mouseover-expand-gpt-menu
// @version      1.2.0
// @description  Temporarily opens ChatGPT's collapsed sidebar on hover and closes it when the pointer leaves.
// @author       HankAviator
// @match        https://chatgpt.com/*
// @match        https://chat.openai.com/*
// @run-at       document-idle
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  const CONFIG = {
    collapsedHoverWidth: 56,
    openDelayMs: 0,
    closeDelayMs: 50,
    transitionSettleMs: 450,
    expandedMinWidth: 120,
    forceCollapseOnLeave: false,
    debug: false,
  };

  const SELECTORS = {
    openButton: [
      'button[aria-label="Open sidebar"]',
      '[role="button"][aria-label="Open sidebar"]',
      'button[title="Open sidebar"]',
      '[role="button"][title="Open sidebar"]',
    ].join(','),
    closeButton: [
      '[data-testid="close-sidebar-button"]',
      'button[aria-label="Close sidebar"]',
      '[role="button"][aria-label="Close sidebar"]',
      'button[title="Close sidebar"]',
      '[role="button"][title="Close sidebar"]',
    ].join(','),
    expandedSidebar: [
      'nav[aria-label="Chat history"]',
      '#stage-slideover-sidebar',
    ].join(','),
    collapsedRail: [
      '#stage-sidebar-tiny-bar',
      'nav[aria-label="Sidebar"]',
    ].join(','),
  };

  let openedByScript = false;
  let openTimer = 0;
  let closeTimer = 0;
  let transitionTimer = 0;
  let transition = null;
  let lastPointer = { x: -1, y: -1 };
  let observer = null;

  function log(...args) {
    if (CONFIG.debug) {
      console.log('[ChatGPT hover sidebar]', ...args);
    }
  }

  function clearTimer(timerId) {
    if (timerId) {
      window.clearTimeout(timerId);
    }
    return 0;
  }

  function getRect(element) {
    return element ? element.getBoundingClientRect() : null;
  }

  function pointInRect(point, rect) {
    return (
      rect &&
      point.x >= rect.left &&
      point.x <= rect.right &&
      point.y >= rect.top &&
      point.y <= rect.bottom
    );
  }

  function elementLooksUsable(element) {
    if (!element || !element.isConnected) return false;

    const rect = getRect(element);
    if (!rect || rect.width <= 0 || rect.height <= 0) return false;

    for (let node = element; node && node.nodeType === Node.ELEMENT_NODE; node = node.parentElement) {
      const style = window.getComputedStyle(node);
      if (
        style.display === 'none' ||
        style.visibility === 'hidden' ||
        style.pointerEvents === 'none' ||
        Number(style.opacity) === 0
      ) {
        return false;
      }
    }

    return true;
  }

  function findUsable(selector) {
    return Array.from(document.querySelectorAll(selector)).find(elementLooksUsable) || null;
  }

  function getOpenButton() {
    return findUsable(SELECTORS.openButton);
  }

  function getCloseButton() {
    return findUsable(SELECTORS.closeButton);
  }

  function getExpandedSidebar() {
    const sidebar = findUsable(SELECTORS.expandedSidebar);
    if (sidebar) return sidebar;

    const closeButton = getCloseButton();
    return closeButton ? closeButton.closest('#stage-slideover-sidebar, nav[aria-label="Chat history"]') : null;
  }

  function getCollapsedRail() {
    return findUsable(SELECTORS.collapsedRail);
  }

  function isSidebarOpen() {
    // ChatGPT currently keeps both open and close controls mounted. The useful
    // signal is which control is interactive, not whether it exists.
    return Boolean(getCloseButton());
  }

  function isSidebarFullyExpanded() {
    if (!isSidebarOpen()) return false;

    const rect = getRect(getExpandedSidebar());
    return !rect || rect.width >= CONFIG.expandedMinWidth;
  }

  function isInCollapsedHoverArea(point) {
    const rail = getCollapsedRail();
    const railRect = getRect(rail);

    if (railRect && pointInRect(point, railRect)) {
      return true;
    }

    return point.x >= 0 && point.x <= CONFIG.collapsedHoverWidth && point.y >= 0;
  }

  function isPointerInsideExpandedSidebar() {
    const sidebar = getExpandedSidebar();
    const rect = getRect(sidebar);
    return pointInRect(lastPointer, rect);
  }

  function clickButton(button, reason) {
    if (!button) return false;

    log(reason, button);
    button.click();
    return true;
  }

  function beginTransition(direction) {
    transition = direction;
    openTimer = clearTimer(openTimer);
    closeTimer = clearTimer(closeTimer);
    transitionTimer = clearTimer(transitionTimer);
    transitionTimer = window.setTimeout(settleTransition, CONFIG.transitionSettleMs);
  }

  function settleTransition() {
    const completedTransition = transition;
    transition = null;
    transitionTimer = 0;

    if (
      (completedTransition === 'opening' || completedTransition === 'observing') &&
      isSidebarOpen() &&
      !isSidebarFullyExpanded()
    ) {
      // A second toggle during ChatGPT's opening animation can leave the page
      // in a clipped, rail-width state. Reset it to the collapsed state first;
      // syncFromPointer() can then perform a clean open if the pointer remains
      // over the rail.
      if (clickButton(getCloseButton(), 'resetting incomplete sidebar open')) {
        beginTransition('closing');
        return;
      }
    }

    if (completedTransition === 'closing' && !isSidebarOpen()) {
      openedByScript = false;
    }

    syncFromPointer();
  }

  function scheduleOpen() {
    closeTimer = clearTimer(closeTimer);
    if (openTimer || transition || isSidebarOpen()) return;

    openTimer = window.setTimeout(() => {
      openTimer = 0;
      if (transition || isSidebarOpen() || !isInCollapsedHoverArea(lastPointer)) return;

      const opened = clickButton(getOpenButton(), 'opening sidebar');
      if (opened) {
        openedByScript = true;
        beginTransition('opening');
      }
    }, CONFIG.openDelayMs);
  }

  function scheduleClose() {
    openTimer = clearTimer(openTimer);
    if (closeTimer || transition || !isSidebarFullyExpanded()) return;
    if (!CONFIG.forceCollapseOnLeave && !openedByScript) return;

    closeTimer = window.setTimeout(() => {
      closeTimer = 0;
      if (transition || !isSidebarFullyExpanded() || isPointerInsideExpandedSidebar()) return;
      if (!CONFIG.forceCollapseOnLeave && !openedByScript) return;

      const closed = clickButton(getCloseButton(), 'closing sidebar');
      if (closed) {
        beginTransition('closing');
      }
    }, CONFIG.closeDelayMs);
  }

  function syncFromPointer() {
    if (transition) return;

    if (isSidebarFullyExpanded()) {
      if (isPointerInsideExpandedSidebar()) {
        closeTimer = clearTimer(closeTimer);
      } else {
        scheduleClose();
      }
      return;
    }

    if (isSidebarOpen()) {
      // This may be a native transition that started outside the script, or a
      // clipped state left over from an earlier race. Observe one settle window
      // before deciding whether it needs to be reset.
      beginTransition('observing');
      return;
    }

    if (isInCollapsedHoverArea(lastPointer)) {
      scheduleOpen();
    } else {
      openTimer = clearTimer(openTimer);
    }
  }

  function handlePointerMove(event) {
    lastPointer = { x: event.clientX, y: event.clientY };
    syncFromPointer();
  }

  function handlePointerLeaveDocument() {
    lastPointer = { x: -1, y: -1 };
    openTimer = clearTimer(openTimer);
    scheduleClose();
  }

  function attachObservers() {
    if (observer) return;

    observer = new MutationObserver(() => {
      // ChatGPT is an SPA and can replace the sidebar subtree after navigation,
      // login changes, or responsive layout changes. Re-evaluate against the
      // current DOM instead of holding stale node references.
      syncFromPointer();
    });

    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['aria-label', 'title', 'data-testid', 'style', 'class'],
    });
  }

  function init() {
    document.addEventListener('mousemove', handlePointerMove, { passive: true });
    document.addEventListener('mouseleave', handlePointerLeaveDocument, { passive: true });
    window.addEventListener('blur', handlePointerLeaveDocument, { passive: true });
    attachObservers();
    syncFromPointer();
    log('initialized');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
