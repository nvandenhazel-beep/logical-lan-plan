/**
 * Lemniscaat-zijpaneel: live Cisco IOS-configuratie en CCNA-uitleg per apparaat.
 */

import { generateIosConfig } from '../../engine/lan/index.js';

export function renderIosInspector({ state, selectedDeviceId, onSelectDevice, onClose }) {
  const aside = document.createElement('aside');
  aside.className = 'lan-ios-drawer';
  aside.id = 'lan-ios-inspector';

  const head = document.createElement('div');
  head.className = 'lan-ios-head';
  head.innerHTML = `<h3>IOS-Inspecteur (Lemniscaat)</h3>`;

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'lan-ios-tab';
  closeBtn.id = 'lan-ios-close-btn';
  closeBtn.textContent = 'Sluiten ✕';
  closeBtn.addEventListener('click', onClose);
  head.appendChild(closeBtn);
  aside.appendChild(head);

  const tabs = document.createElement('div');
  tabs.className = 'lan-ios-tabs';

  const activeId =
    selectedDeviceId && state.level.devices.some((d) => d.id === selectedDeviceId)
      ? selectedDeviceId
      : state.level.devices[0]?.id;

  for (const dev of state.level.devices) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `lan-ios-tab${dev.id === activeId ? ' active' : ''}`;
    btn.textContent = dev.label;
    btn.addEventListener('click', () => onSelectDevice(dev.id));
    tabs.appendChild(btn);
  }
  aside.appendChild(tabs);

  const ios = generateIosConfig(state, activeId);

  const pre = document.createElement('pre');
  pre.className = 'lan-ios-code';
  pre.textContent = ios.lines.join('\n');
  aside.appendChild(pre);

  for (const noteText of ios.explanations) {
    const note = document.createElement('div');
    note.className = 'lan-ios-note';
    note.textContent = noteText;
    aside.appendChild(note);
  }

  return aside;
}
