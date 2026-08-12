// ==UserScript==
// @name         ChatGPT Hover Sidebar Drawer
// @namespace    https://github.com/HankAviator/mouseover-expand-gpt-menu
// @version      1.3.0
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
  let pointerX = -1;
  let pointerY = -1;
  let syncFrame = 0;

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

  function pointInRect(x, y, rect) {
    return (
      rect &&
      x >= rect.left &&
      x <= rect.right &&
      y >= rect.top &&
      y <= rect.bottom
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
    // Do not create an Array on every pointer update.
    for (const element of document.querySelectorAll(selector)) {
      if (elementLooksUsable(element)) return element;
    }
    return null;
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

  function isInCollapsedHoverArea() {
    const rail = getCollapsedRail();
    const railRect = getRect(rail);

    if (railRect && pointInRect(pointerX, pointerY, railRect)) {
      return true;
    }

    return pointerX >= 0 && pointerX <= CONFIG.collapsedHoverWidth && pointerY >= 0;
  }

  function isPointerInsideExpandedSidebar() {
    const sidebar = getExpandedSidebar();
    const rect = getRect(sidebar);
    return pointInRect(pointerX, pointerY, rect);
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

    openTimer = window.setTimeout(openSidebar, CONFIG.openDelayMs);
  }

  function openSidebar() {
    openTimer = 0;
    if (transition || isSidebarOpen() || !isInCollapsedHoverArea()) return;

    const opened = clickButton(getOpenButton(), 'opening sidebar');
    if (opened) {
      openedByScript = true;
      beginTransition('opening');
    }
  }

  function scheduleClose() {
    openTimer = clearTimer(openTimer);
    if (closeTimer || transition || !isSidebarFullyExpanded()) return;
    if (!CONFIG.forceCollapseOnLeave && !openedByScript) return;

    closeTimer = window.setTimeout(closeSidebar, CONFIG.closeDelayMs);
  }

  function closeSidebar() {
    closeTimer = 0;
    if (transition || !isSidebarFullyExpanded() || isPointerInsideExpandedSidebar()) return;
    if (!CONFIG.forceCollapseOnLeave && !openedByScript) return;

    const closed = clickButton(getCloseButton(), 'closing sidebar');
    if (closed) {
      beginTransition('closing');
    }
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

    if (isInCollapsedHoverArea()) {
      scheduleOpen();
    } else {
      openTimer = clearTimer(openTimer);
    }
  }

  function handlePointerMove(event) {
    pointerX = event.clientX;
    pointerY = event.clientY;

    // Pointer events can arrive much faster than the display refresh rate.
    // Keep only one pending callback instead of repeatedly scanning the DOM.
    if (!syncFrame) {
      syncFrame = window.requestAnimationFrame(flushPointerSync);
    }
  }

  function flushPointerSync() {
    syncFrame = 0;
    syncFromPointer();
  }

  function handlePointerLeaveDocument() {
    pointerX = -1;
    pointerY = -1;
    if (syncFrame) {
      window.cancelAnimationFrame(syncFrame);
      syncFrame = 0;
    }
    openTimer = clearTimer(openTimer);
    scheduleClose();
  }

  function init() {
    document.addEventListener('pointermove', handlePointerMove, { passive: true });
    document.addEventListener('mouseleave', handlePointerLeaveDocument);
    window.addEventListener('blur', handlePointerLeaveDocument);
    syncFromPointer();
    log('initialized');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
