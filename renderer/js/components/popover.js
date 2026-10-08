// ── Popover — painel suspenso aberto por um botão ─────────
//
// Usado nos filtros de cada gráfico, no menu "⋯" e na lista de presets da
// Dashboard Equipe. Um aberto por vez. O botão ganha aria-expanded; Esc ou
// clique fora fecham e devolvem o foco ao botão; Tab circula dentro do painel.
// Os listeners globais só existem enquanto um painel está aberto.

import { trapTab, focusables } from './a11y.js';

let current = null;   // { button, panel, onClose }

export function isPopoverOpen(panel) {
  return current?.panel === panel;
}

export function openPopover(button, panel, { onClose, focus = 'first' } = {}) {
  if (current) closePopover({ restoreFocus: false });
  current = { button, panel, onClose };
  panel.hidden = false;
  button.setAttribute('aria-expanded', 'true');
  document.addEventListener('keydown', onKey, true);
  document.addEventListener('pointerdown', onPointer, true);
  if (focus === 'first') (focusables(panel)[0] ?? panel).focus();
}

export function closePopover({ restoreFocus = true } = {}) {
  if (!current) return;
  const { button, panel, onClose } = current;
  current = null;
  panel.hidden = true;
  button.setAttribute('aria-expanded', 'false');
  document.removeEventListener('keydown', onKey, true);
  document.removeEventListener('pointerdown', onPointer, true);
  if (restoreFocus && button.isConnected) button.focus();
  onClose?.();
}

export function togglePopover(button, panel, opts) {
  if (isPopoverOpen(panel)) closePopover();
  else openPopover(button, panel, opts);
}

function onKey(e) {
  if (!current) return;
  if (!current.panel.isConnected) { closePopover({ restoreFocus: false }); return; }
  if (e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();   // não fecha o que estiver por baixo
    closePopover();
  } else if (e.key === 'Tab') {
    trapTab(e, current.panel);
  }
}

function onPointer(e) {
  if (!current) return;
  const { button, panel } = current;
  if (!panel.isConnected) { closePopover({ restoreFocus: false }); return; }
  if (!panel.contains(e.target) && !button.contains(e.target)) closePopover({ restoreFocus: false });
}
