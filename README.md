# ChatGPT Hover Sidebar Drawer

A Tampermonkey/Violentmonkey userscript that turns ChatGPT's collapsed left sidebar into a temporary hover drawer.

When the sidebar is collapsed, move the pointer over the left sidebar rail or left edge of the page to open it. When the pointer leaves the expanded sidebar, the script collapses it again by clicking ChatGPT's own sidebar toggle button.

The drawer stays open while you use a menu, choose a project, confirm deletion, or drag a chat. Once the action ends, the drawer closes if the pointer is outside. A sidebar you opened manually stays open by default.

## Supported Sites

- `https://chatgpt.com/*`
- `https://chat.openai.com/*`

## Install

1. Install a userscript manager:
   - [Tampermonkey](https://www.tampermonkey.net/)
   - [Violentmonkey](https://violentmonkey.github.io/)
2. Create a new userscript.
3. Paste the contents of [mouseover-expand-gpt-menu.user.js](./mouseover-expand-gpt-menu.user.js).
4. Save the script and reload ChatGPT.

## How It Works

The script does not recreate or restyle ChatGPT's sidebar. It uses ChatGPT's existing controls:

- Open selector: `button[aria-label="Open sidebar"]`
- Close selector: `[data-testid="close-sidebar-button"]`, with `button[aria-label="Close sidebar"]` as a fallback
- Expanded sidebar selector: `nav[aria-label="Chat history"]`, with `#stage-slideover-sidebar` as a fallback
- Collapsed rail selector: `#stage-sidebar-tiny-bar`, with `nav[aria-label="Sidebar"]` as a fallback

ChatGPT currently keeps both expanded and collapsed sidebar elements in the DOM, then changes interactivity with styles such as `pointer-events`. For that reason, this script checks whether controls are visible and usable instead of only checking whether elements exist.

Open and close actions are guarded until ChatGPT's drawer transition settles. If
an interrupted open leaves the sidebar clipped to the narrow rail width, the
script resets it to the collapsed state before allowing another hover-open.

## Notes

Pointer movement uses cached sidebar dimensions. The script rechecks the page at sidebar boundaries, after transitions, and after resizing. It uses no polling or animation loop. While a popup is active, a temporary observer watches the popup and its ancestors for dismissal without scanning the page for changes.

Any visible menu or dialog can delay closing, including one opened outside the sidebar. Changes to ChatGPT's markup may require selector updates.
