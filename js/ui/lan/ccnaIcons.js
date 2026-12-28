/**
 * Authentieke Cisco CCNA / Packet Tracer SVG-topologiesymbolen en onderdeel-emblemen.
 * Gebaseerd op de standaard Cisco Network Topology Icons (Cerulean Blue #049fd9 / #006699).
 */

export function getCiscoDeviceSvg(device) {
  const type = device.type;
  const isLaptop =
    type === 'pc' &&
    (device.id.toLowerCase().includes('admin') ||
      (device.ports || []).some((p) => p.media === 'console'));

  if (type === 'router') {
    // Iconische Cisco 3D Router-cilinder (puck) met 4 gekruiste witte pijlen
    return `
      <svg class="lan-cisco-icon" viewBox="0 0 88 58" aria-hidden="true">
        <defs>
          <linearGradient id="cisco-rtr-top" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#2bb3e8"/>
            <stop offset="100%" stop-color="#0480b8"/>
          </linearGradient>
          <linearGradient id="cisco-rtr-side" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="#005073"/>
            <stop offset="45%" stop-color="#0480b8"/>
            <stop offset="100%" stop-color="#003f5c"/>
          </linearGradient>
        </defs>
        <ellipse cx="44" cy="40" rx="34" ry="13" fill="rgba(0,40,70,0.18)"/>
        <path d="M10 21 L10 38 A34 13 0 0 0 78 38 L78 21 Z" fill="url(#cisco-rtr-side)" stroke="#003954" stroke-width="1.4"/>
        <ellipse cx="44" cy="21" rx="34" ry="13" fill="url(#cisco-rtr-top)" stroke="#ffffff" stroke-width="1.2"/>
        <!-- 4 klassieke Cisco router-pijlen (2 inwaarts, 2 uitwaarts) -->
        <g stroke="#ffffff" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" fill="none">
          <!-- linksboven naar midden -->
          <line x1="25" y1="14" x2="37" y2="19"/>
          <polyline points="32,19 37,19 35,15"/>
          <!-- rechtsonder naar midden -->
          <line x1="63" y1="28" x2="51" y2="23"/>
          <polyline points="56,23 51,23 53,27"/>
          <!-- midden naar rechtsboven -->
          <line x1="49" y1="19" x2="62" y2="14"/>
          <polyline points="56,14 62,14 60,18"/>
          <!-- midden naar linksonder -->
          <line x1="39" y1="23" x2="26" y2="28"/>
          <polyline points="32,28 26,28 28,24"/>
        </g>
      </svg>
    `;
  }

  if (type === 'switch') {
    // Iconische Cisco Workgroup Switch: 3D blauwe platte doos met 4 tegengestelde witte pijlen
    return `
      <svg class="lan-cisco-icon" viewBox="0 0 96 54" aria-hidden="true">
        <defs>
          <linearGradient id="cisco-sw-top" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#2bb3e8"/>
            <stop offset="100%" stop-color="#0480b8"/>
          </linearGradient>
          <linearGradient id="cisco-sw-front" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#006494"/>
            <stop offset="100%" stop-color="#004466"/>
          </linearGradient>
        </defs>
        <polygon points="10,44 76,44 88,35 22,35" fill="rgba(0,40,70,0.16)"/>
        <!-- Bovenkant -->
        <polygon points="18,12 86,12 74,28 6,28" fill="url(#cisco-sw-top)" stroke="#ffffff" stroke-width="1.2"/>
        <!-- Voorkant -->
        <rect x="6" y="28" width="68" height="14" fill="url(#cisco-sw-front)" stroke="#003954" stroke-width="1.3"/>
        <!-- Rechter zijkant -->
        <polygon points="74,28 86,12 86,26 74,42" fill="#003f5c" stroke="#00324a" stroke-width="1.2"/>
        <!-- Status LED's op frontpaneel -->
        <circle cx="13" cy="35" r="1.8" fill="#4ade80"/>
        <circle cx="19" cy="35" r="1.8" fill="#4ade80"/>
        <rect x="27" y="33" width="6" height="4" rx="0.8" fill="#0c1b29"/>
        <rect x="35" y="33" width="6" height="4" rx="0.8" fill="#0c1b29"/>
        <rect x="43" y="33" width="6" height="4" rx="0.8" fill="#0c1b29"/>
        <rect x="51" y="33" width="6" height="4" rx="0.8" fill="#0c1b29"/>
        <rect x="61" y="33" width="7" height="4" rx="0.8" fill="#1e293b" stroke="#38bdf8" stroke-width="0.7"/>
        <!-- 4 klassieke tegengestelde witte switch-pijlen -->
        <g stroke="#ffffff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" fill="none">
          <line x1="25" y1="16.5" x2="43" y2="16.5"/>
          <polyline points="39,14 43,16.5 39,19"/>
          <line x1="68" y1="16.5" x2="50" y2="16.5"/>
          <polyline points="54,14 50,16.5 54,19"/>
          <line x1="41" y1="23.5" x2="23" y2="23.5"/>
          <polyline points="27,21 23,23.5 27,26"/>
          <line x1="48" y1="23.5" x2="66" y2="23.5"/>
          <polyline points="62,21 66,23.5 62,26"/>
        </g>
      </svg>
    `;
  }

  if (type === 'server') {
    // Iconische Cisco 3D Server-toren
    return `
      <svg class="lan-cisco-icon" viewBox="0 0 64 62" aria-hidden="true">
        <defs>
          <linearGradient id="cisco-srv-front" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#33a8db"/>
            <stop offset="100%" stop-color="#026c9e"/>
          </linearGradient>
        </defs>
        <polygon points="18,12 40,12 48,6 26,6" fill="#5cc4ee" stroke="#ffffff" stroke-width="1"/>
        <rect x="18" y="12" width="22" height="44" rx="1.5" fill="url(#cisco-srv-front)" stroke="#004466" stroke-width="1.3"/>
        <polygon points="40,12 48,6 48,49 40,56" fill="#004b70" stroke="#003552" stroke-width="1.2"/>
        <!-- Drive bays & LEDs -->
        <line x1="21" y1="19" x2="37" y2="19" stroke="#e0f2fe" stroke-width="1.8"/>
        <line x1="21" y1="24" x2="37" y2="24" stroke="#e0f2fe" stroke-width="1.8"/>
        <line x1="21" y1="29" x2="37" y2="29" stroke="#bae6fd" stroke-width="1.5"/>
        <rect x="22" y="36" width="14" height="12" rx="1" fill="#003c5c" opacity="0.55"/>
        <circle cx="24" cy="51" r="1.8" fill="#4ade80"/>
        <circle cx="29" cy="51" r="1.5" fill="#facc15"/>
      </svg>
    `;
  }

  if (isLaptop) {
    // Cisco Packet Tracer Laptop (Beheer-PC)
    return `
      <svg class="lan-cisco-icon" viewBox="0 0 80 54" aria-hidden="true">
        <rect x="16" y="8" width="48" height="30" rx="2.5" fill="#005a87" stroke="#003d5c" stroke-width="1.4"/>
        <rect x="20" y="12" width="40" height="22" rx="1" fill="#bae6fd"/>
        <text x="40" y="26" text-anchor="middle" font-family="monospace" font-size="8" font-weight="700" fill="#004466">CLI&gt;_</text>
        <polygon points="10,40 70,40 76,48 4,48" fill="#0480b8" stroke="#003d5c" stroke-width="1.3"/>
        <line x1="30" y1="44" x2="50" y2="44" stroke="#e0f2fe" stroke-width="1.6" stroke-linecap="round"/>
      </svg>
    `;
  }

  // Cisco Packet Tracer Desktop PC (Monitor + voet + systeemkast)
  return `
    <svg class="lan-cisco-icon" viewBox="0 0 78 58" aria-hidden="true">
      <defs>
        <linearGradient id="cisco-pc-scr" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#e0f2fe"/>
          <stop offset="100%" stop-color="#7dd3fc"/>
        </linearGradient>
      </defs>
      <!-- Monitor -->
      <rect x="16" y="7" width="46" height="31" rx="2.5" fill="#0277ad" stroke="#004466" stroke-width="1.4"/>
      <rect x="20" y="11" width="38" height="23" rx="1" fill="url(#cisco-pc-scr)"/>
      <!-- Voet -->
      <rect x="34" y="38" width="10" height="5" fill="#005073"/>
      <!-- Desktop behuizing -->
      <rect x="12" y="43" width="54" height="10" rx="2" fill="#005d8c" stroke="#003b59" stroke-width="1.3"/>
      <circle cx="58" cy="48" r="1.8" fill="#4ade80"/>
      <line x1="18" y1="48" x2="36" y2="48" stroke="#bae6fd" stroke-width="1.6" stroke-linecap="round"/>
    </svg>
  `;
}

/**
 * Authentiek CCNA onderdeel-embleem voor op de Wereldkaart.
 */
export function getWorldCcnaEmblem(worldId) {
  if (worldId === 'world-1') {
    return getCiscoDeviceSvg({ type: 'switch', id: 'emblem-sw' });
  }
  if (worldId === 'world-2') {
    return getCiscoDeviceSvg({ type: 'router', id: 'emblem-rtr' });
  }
  if (worldId === 'world-3') {
    // CCNA Module 11 Bit-Boundary / Subnet Mask symbool
    return `
      <svg class="lan-cisco-icon" viewBox="0 0 88 54" aria-hidden="true">
        <rect x="4" y="10" width="34" height="34" rx="4" fill="#006699" stroke="#004466" stroke-width="1.4"/>
        <rect x="39" y="10" width="21" height="34" rx="2" fill="#0d9488" stroke="#0f5c56" stroke-width="1.4"/>
        <rect x="63" y="10" width="22" height="34" rx="4" fill="#d97706" stroke="#92400e" stroke-width="1.4"/>
        <text x="21" y="31" text-anchor="middle" font-family="monospace" font-size="11" font-weight="700" fill="#ffffff">NET</text>
        <text x="49.5" y="31" text-anchor="middle" font-family="monospace" font-size="9.5" font-weight="700" fill="#ffffff">SUB</text>
        <text x="74" y="31" text-anchor="middle" font-family="monospace" font-size="9.5" font-weight="700" fill="#ffffff">HST</text>
        <line x1="61.5" y1="4" x2="61.5" y2="50" stroke="#111827" stroke-width="2" stroke-dasharray="3 2"/>
      </svg>
    `;
  }
  // Wereld 4: CCNA Module 3 802.1Q Tagged Ethernet Frame symbool
  return `
    <svg class="lan-cisco-icon" viewBox="0 0 92 54" aria-hidden="true">
      <rect x="4" y="14" width="20" height="26" rx="3" fill="#005073"/>
      <rect x="25" y="11" width="28" height="32" rx="3" fill="#f59e0b" stroke="#92400e" stroke-width="1.5"/>
      <rect x="54" y="14" width="34" height="26" rx="3" fill="#0277ad"/>
      <text x="14" y="30" text-anchor="middle" font-family="monospace" font-size="8.5" font-weight="700" fill="#ffffff">MAC</text>
      <text x="39" y="25" text-anchor="middle" font-family="monospace" font-size="8" font-weight="700" fill="#111827">802.1Q</text>
      <text x="39" y="36" text-anchor="middle" font-family="monospace" font-size="9" font-weight="700" fill="#111827">VID</text>
      <text x="71" y="30" text-anchor="middle" font-family="monospace" font-size="8.5" font-weight="700" fill="#ffffff">DATA</text>
    </svg>
  `;
}

/**
 * Packet Tracer kabel-icoon voor in de Kabel-lade (zwart solid, zwart dashed, oranje fiber, lichtblauw console).
 */
export function getCableSymbolSvg(cableType) {
  if (cableType === 'crossover') {
    return `<svg width="32" height="14" viewBox="0 0 32 14" aria-hidden="true"><line x1="2" y1="7" x2="30" y2="7" stroke="#111827" stroke-width="3" stroke-dasharray="5 3"/></svg>`;
  }
  if (cableType === 'fiber') {
    return `<svg width="32" height="14" viewBox="0 0 32 14" aria-hidden="true"><line x1="2" y1="7" x2="30" y2="7" stroke="#f97316" stroke-width="3.2" stroke-linecap="round"/></svg>`;
  }
  if (cableType === 'console') {
    return `<svg width="32" height="14" viewBox="0 0 32 14" aria-hidden="true"><path d="M2 10 Q16 0 30 10" fill="none" stroke="#0ea5e9" stroke-width="3" stroke-linecap="round"/></svg>`;
  }
  // Straight-through: ononderbroken zwart (Cisco Packet Tracer standaard)
  return `<svg width="32" height="14" viewBox="0 0 32 14" aria-hidden="true"><line x1="2" y1="7" x2="30" y2="7" stroke="#111827" stroke-width="3" stroke-linecap="round"/></svg>`;
}
