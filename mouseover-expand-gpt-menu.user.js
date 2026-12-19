// ==UserScript==
// @name         ChatGPT Hover Sidebar Drawer
// @namespace    https://github.com/HankAviator/mouseover-expand-gpt-menu
// @version      1.9.2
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

  function sidebarButton(label) {
    return `:is(button, [role="button"]):is([aria-label="${label}"], [title="${label}"])`;
  }

  const SELECTORS = {
    overlay: [
      '[role="menu"]',
      '[role="dialog"]',
      '[role="alertdialog"]',
      '[role="listbox"]',
      '[aria-modal="true"]',
      'dialog[open]',
      '[data-radix-popper-content-wrapper] [data-state="open"]',
    ].join(','),
    openButton: [
      'button[data-initial-home-action="app-shell-sidebar:expand"]',
      sidebarButton('Show sidebar'),
      sidebarButton('Open sidebar'),
    ].join(','),
    closeButton: [
      'button[data-initial-home-action="app-shell-sidebar:collapse"]',
      '[data-testid="close-sidebar-button"]',
      sidebarButton('Hide sidebar'),
      sidebarButton('Close sidebar'),
    ].join(','),
    expandedSidebar: [
      '#app-shell-sidebar',
      'nav[aria-label="Chat history"]',
      '#stage-slideover-sidebar',
    ].join(','),
    collapsedRail: [
      '[data-app-navigation-rail="true"]',
      '#stage-sidebar-tiny-bar',
      'nav[aria-label="Show sidebar"]',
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
  let bounds = null;
  let expanded = false;
  let inside = false;
  let dragging = false;
  let heldOverlay = null;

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
    if (!element.isConnected || element.disabled || element.closest('[inert]')) return false;

    const rect = getRect(element);
    if (!rect || rect.width <= 0 || rect.height <= 0) return false;

    // The rail uses pointer-events:none, but its buttons override it with auto.
    // Only the target's computed value determines pointer eligibility.
    const style = window.getComputedStyle(element);
    if (style.visibility !== 'visible' || style.pointerEvents === 'none') return false;
    for (let node = element; node; node = node.parentElement) {
      if (Number(window.getComputedStyle(node).opacity) === 0) return false;
    }

    return true;
  }

  function findUsable(selector) {
    for (const element of document.querySelectorAll(selector)) {
      if (elementLooksUsable(element)) return element;
    }
    return null;
  }

  function pointerInside() {
    return pointInRect(pointerX, pointerY, bounds) ||
      (!expanded && pointerX >= 0 && pointerX <= CONFIG.collapsedHoverWidth && pointerY >= 0);
  }

  function cancelClose() {
    closeTimer = clearTimer(closeTimer);
    if (heldOverlay) {
      overlayObserver.disconnect();
      heldOverlay = null;
    }
  }

  // ChatGPT renders menus and dialogs outside the sidebar. Watch only the
  // active popup and its path to the root, including removal of a portal.
  const overlayObserver = new MutationObserver(records => {
    if (!heldOverlay || (heldOverlay.isConnected && records.every(r => r.type === 'childList'))) return;
    // Allow a submenu or confirmation to replace the previous popup.
    beginTransition('overlay', CONFIG.closeDelayMs);
  });

  function waitForOverlay() {
    for (const popup of document.querySelectorAll(SELECTORS.overlay)) {
      if (popup.closest('[hidden], [data-state="closed"]') || !popup.getClientRects().length) continue;
      if (window.getComputedStyle(popup).visibility === 'hidden') continue;
      heldOverlay = popup;
      for (let node = popup; node; node = node.parentElement) {
        overlayObserver.observe(node, {
          childList: node !== popup,
          attributeFilter: ['hidden', 'open', 'data-state', 'aria-hidden', 'style', 'class', 'role'],
        });
      }
      return true;
    }
    return false;
  }

  function beginTransition(direction, delay = CONFIG.transitionSettleMs) {
    transition = direction;
    openTimer = clearTimer(openTimer);
    cancelClose();
    transitionTimer = clearTimer(transitionTimer);
    transitionTimer = window.setTimeout(settleTransition, delay);
  }

  function toggle(button, direction) {
    log(direction, button);
    beginTransition(direction);
    button.click();
  }

  function settleTransition() {
    const completed = transition;
    transition = null;
    transitionTimer = 0;
    refreshBounds(completed);
  }

  function refreshBounds(completed) {
    if (transition) return;
    // Modal dialogs can temporarily disable all sidebar controls.
    if (heldOverlay) return;
    if ((openedByScript || CONFIG.forceCollapseOnLeave) && completed !== 'closing' && waitForOverlay()) return;
    const close = findUsable(SELECTORS.closeButton);
    expanded = Boolean(close);
    const panel = findUsable(expanded ? SELECTORS.expandedSidebar : SELECTORS.collapsedRail);
    // The Hide sidebar button can sit above the history navigation.
    const container = close?.closest('aside, [role="complementary"]');
    bounds = getRect(container && (!panel || container.contains(panel)) ? container : panel);
    inside = pointerInside();

    if (!expanded) {
      openedByScript = false;
      cancelClose();
      if (inside && completed !== 'opening' && completed !== 'manual') scheduleOpen();
      return;
    }

    if (bounds && bounds.width < CONFIG.expandedMinWidth) {
      // Give a native animation time to finish before resetting a clipped drawer.
      if (completed === 'opening' || completed === 'observing') {
        toggle(close, 'closing');
      } else {
        beginTransition('observing');
      }
      return;
    }

    if (inside) cancelClose();
    else if (completed === 'exit' && !dragging) toggle(close, 'closing');
    else scheduleClose();
  }

  function scheduleOpen() {
    if (openTimer || transition) return;
    openTimer = window.setTimeout(() => {
      openTimer = 0;
      if (!inside || dragging) return;
      if (findUsable(SELECTORS.closeButton)) {
        refreshBounds();
        return;
      }
      const open = findUsable(SELECTORS.openButton);
      if (open) {
        openedByScript = true;
        toggle(open, 'opening');
      }
    }, CONFIG.openDelayMs);
  }

  function scheduleClose() {
    if (closeTimer || transition || heldOverlay || dragging || inside || !expanded) return;
    if (!CONFIG.forceCollapseOnLeave && !openedByScript) return;
    closeTimer = window.setTimeout(() => {
      closeTimer = 0;
      if (!inside && !dragging) refreshBounds('exit');
    }, CONFIG.closeDelayMs);
  }

  // Normal movement only compares coordinates with cached bounds.
  function updatePointer(x, y) {
    pointerX = x;
    pointerY = y;
    if (transition || dragging || heldOverlay) return;
    const next = pointerInside();
    if (next === inside) return;
    inside = next;
    if (inside) {
      cancelClose();
      if (!expanded) scheduleOpen();
    } else {
      openTimer = clearTimer(openTimer);
      scheduleClose();
    }
  }

  function leaveDocument() {
    updatePointer(-1, -1);
  }

  function init() {
    document.addEventListener('pointermove', e => updatePointer(e.clientX, e.clientY), { passive: true });
    document.addEventListener('mouseleave', leaveDocument);
    window.addEventListener('blur', leaveDocument);
    let resizeTimer;
    window.addEventListener('resize', () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(refreshBounds, 100);
    });
    // Keyboard shortcuts can collapse a manually opened sidebar without a click.
    document.addEventListener('pointerover', e => {
      if (!expanded || transition || heldOverlay || e.clientX > CONFIG.collapsedHoverWidth) return;
      if (e.target.closest(SELECTORS.collapsedRail)) {
        pointerX = e.clientX;
        pointerY = e.clientY;
        refreshBounds();
      }
    });
    document.addEventListener('click', e => {
      if (!e.isTrusted || !e.target.closest(SELECTORS.openButton + ',' + SELECTORS.closeButton)) return;
      openedByScript = false;
      beginTransition('manual');
    }, true);
    document.addEventListener('dragstart', e => {
      if (heldOverlay || !e.target.closest(SELECTORS.expandedSidebar)) return;
      dragging = true;
      cancelClose();
    }, true);
    function finishDrag(e) {
      if (!dragging) return;
      dragging = false;
      updatePointer(e.clientX, e.clientY);
      scheduleClose();
    }
    document.addEventListener('drop', finishDrag, true);
    document.addEventListener('dragend', finishDrag, true);
    refreshBounds();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
