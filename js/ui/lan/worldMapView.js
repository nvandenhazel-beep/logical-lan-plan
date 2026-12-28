/**
 * Casual Netwerkkaart met authentieke Cisco CCNA onderdeel-emblemen (worldMapView.js):
 * - Strikt sequentiële ontgrendeling: nieuw level komt pas vrij nadat het vorige gehaald is.
 * - Reeds behaalde levels blijven altijd herspeelbaar voor verbetering (1-2-3 sterren) of oefening.
 * - Eindeloze Ticket-node (∞) per wereld komt vrij zodra het laatste level van die wereld gehaald is.
 */

import {
  computeMasterySummary,
  getLevelStars,
  getNextPlayableLevelId,
  getWorldLevels,
  isEndlessUnlocked,
  isLevelCompleted,
  isLevelUnlocked,
  pickSpacedReviewWorld,
} from '../../engine/lan/index.js';
import { getWorldCcnaEmblem } from './ccnaIcons.js';

function renderStarsHtml(earned) {
  let html = '';
  for (let i = 1; i <= 3; i++) {
    html += `<span class="${i <= earned ? 'lan-star-filled' : 'lan-star-empty'}">★</span>`;
  }
  return html;
}

export function renderWorldMapView({
  worlds,
  levels,
  progress,
  showMastery,
  audioMuted,
  isOverlay,
  onToggleMastery,
  onToggleAudio,
  onSelectLevel,
  onStartEndless,
  onStartSpacedReview,
  onResetProgress,
  onCloseOverlay,
}) {
  const root = document.createElement('div');
  root.className = 'lan-app';

  const mastery = computeMasterySummary(progress, worlds, levels);
  const nextLevelId = getNextPlayableLevelId(progress, levels);
  const nextLevel = levels.find((l) => l.id === nextLevelId);
  const spacedReviewWorld = pickSpacedReviewWorld(progress, worlds, levels);

  // Topbar
  const topbar = document.createElement('header');
  topbar.className = 'lan-topbar';
  topbar.innerHTML = `
    <div class="lan-brand">
      <div class="lan-brand-mark">LAN</div>
      <div>
        <h1 class="lan-brand-title">Logical LAN-PLAN</h1>
      </div>
    </div>
    <div class="lan-topbar-actions">
      <span class="lan-rank-chip tone-${mastery.rank.tone}" id="lan-cis-rank" title="Je huidige CIS-rang op basis van behaalde sterren">
        <span class="lan-rank-code">${mastery.rank.code}</span>
        <span>${mastery.rank.title}</span>
      </span>
      <span class="lan-stat-chip" id="lan-total-stars">
        <span class="lan-star-filled">★</span> ${mastery.totalEarned} / ${mastery.totalMax}
      </span>
    </div>
  `;

  const actions = topbar.querySelector('.lan-topbar-actions');

  const masteryBtn = document.createElement('button');
  masteryBtn.type = 'button';
  masteryBtn.id = 'lan-mastery-toggle';
  masteryBtn.className = `lan-btn${showMastery ? ' lan-btn-active' : ''}`;
  masteryBtn.textContent = `Vaardigheidskaart (${mastery.overallPercent}%)`;
  masteryBtn.addEventListener('click', onToggleMastery);
  actions.appendChild(masteryBtn);

  const audioBtn = document.createElement('button');
  audioBtn.type = 'button';
  audioBtn.id = 'lan-audio-toggle';
  audioBtn.className = 'lan-btn';
  audioBtn.textContent = audioMuted ? '🔇 Geluid uit' : '🔊 Geluid aan';
  audioBtn.addEventListener('click', onToggleAudio);
  actions.appendChild(audioBtn);

  if (isOverlay && onCloseOverlay) {
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.id = 'lan-overlay-close';
    closeBtn.className = 'lan-btn';
    closeBtn.textContent = 'Terug naar hoofdgame ✕';
    closeBtn.addEventListener('click', onCloseOverlay);
    actions.appendChild(closeBtn);
  }

  root.appendChild(topbar);

  // Map main content
  const main = document.createElement('main');
  main.className = 'lan-map-container';

  const hero = document.createElement('section');
  hero.className = 'lan-hero-bar';
  hero.innerHTML = `
    <div class="lan-hero-copy">
      <h2>Plan, verbind en herstel netwerken stap voor stap</h2>
      <p>Doorloop 4 werelden van elk 6 korte opdrachten zonder tijdslimiet. Per level heb je 3 foutkansen; behaalde levels blijven altijd opnieuw speelbaar voor 3 sterren.</p>
    </div>
  `;

  const heroBtns = document.createElement('div');
  heroBtns.className = 'lan-control-row';
  const allCampaignCompleted = levels.length > 0 && levels.every((l) => isLevelCompleted(progress, l.id));
  if (allCampaignCompleted) {
    const targetWorld = spacedReviewWorld || worlds[worlds.length - 1];
    const playBtn = document.createElement('button');
    playBtn.type = 'button';
    playBtn.id = 'lan-continue-btn';
    playBtn.className = 'lan-btn lan-btn-primary';
    playBtn.textContent = '★ Campagne voltooid · Start Eindeloos ticket';
    playBtn.addEventListener('click', () => onStartEndless(targetWorld.id));
    heroBtns.appendChild(playBtn);
  } else if (nextLevel) {
    const playBtn = document.createElement('button');
    playBtn.type = 'button';
    playBtn.id = 'lan-continue-btn';
    playBtn.className = 'lan-btn lan-btn-primary';
    playBtn.textContent = `▶ Verder: ${nextLevel.title}`;
    playBtn.addEventListener('click', () => onSelectLevel(nextLevel.id));
    heroBtns.appendChild(playBtn);
  }
  if (spacedReviewWorld && onStartSpacedReview) {
    const reviewBtn = document.createElement('button');
    reviewBtn.type = 'button';
    reviewBtn.id = 'lan-spaced-review-btn';
    reviewBtn.className = 'lan-btn lan-review-btn';
    reviewBtn.textContent = `↻ Herhaal-oproep (${spacedReviewWorld.unitName || `W${spacedReviewWorld.order}`})`;
    reviewBtn.title = `Korte herhalingsoefening uit Wereld ${spacedReviewWorld.order}: ${spacedReviewWorld.title}`;
    reviewBtn.addEventListener('click', onStartSpacedReview);
    heroBtns.appendChild(reviewBtn);
  }
  if (Object.keys(progress.completed || {}).length > 0 && onResetProgress) {
    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.id = 'lan-reset-progress-btn';
    resetBtn.className = 'lan-btn';
    resetBtn.textContent = 'Voortgang wissen';
    resetBtn.addEventListener('click', onResetProgress);
    heroBtns.appendChild(resetBtn);
  }
  hero.appendChild(heroBtns);
  main.appendChild(hero);

  // Optionele Vaardigheidskaart
  if (showMastery) {
    const drawer = document.createElement('section');
    drawer.className = 'lan-mastery-drawer';
    drawer.id = 'lan-mastery-drawer';

    for (const wm of mastery.byWorld) {
      const worldObj = worlds.find((w) => w.id === wm.worldId);
      const item = document.createElement('div');
      item.className = 'lan-mastery-item';
      item.innerHTML = `
        <div class="lan-mastery-head">
          <span>${wm.title}</span>
          <span>${wm.earnedStars}/${wm.maxStars} ★</span>
        </div>
        <div class="lan-mastery-sub">${wm.unitName} · ${wm.unitStatus.label} · ${wm.clearedCount}/${wm.totalLevels} levels · Eindeloos: ${wm.endlessStats.solved} (reeks ${wm.endlessStats.bestStreak})</div>
        <div class="lan-progress-track">
          <div class="lan-progress-fill" style="width:${wm.percent}%;background:${worldObj?.accent || '#d4ae56'}"></div>
        </div>
      `;
      drawer.appendChild(item);
    }
    main.appendChild(drawer);
  }

  // Werelden met onderdeel-embleem + Compagnie-status + kronkelend levelpad
  for (const world of worlds) {
    const worldLevels = getWorldLevels(world.id, levels);
    const wm = mastery.byWorld.find((x) => x.worldId === world.id);
    const endlessOpen = isEndlessUnlocked(progress, world, levels);

    const zone = document.createElement('section');
    zone.className = 'lan-world-zone';
    zone.id = `lan-zone-${world.id}`;
    zone.style.setProperty('--world-accent', world.accent);

    const header = document.createElement('div');
    header.className = 'lan-world-header';
    header.style.background = `linear-gradient(90deg, ${world.accentSoft} 0%, #22251d 72%)`;
    header.innerHTML = `
      <div class="lan-world-header-left">
        <div class="lan-world-emblem">${getWorldCcnaEmblem(world.id)}</div>
        <div>
          <div class="lan-world-kicker" style="color:${world.accent}">Wereld ${world.order} · ${world.subtitle}</div>
          <h3 class="lan-world-title">${world.title}</h3>
          <p class="lan-world-desc">${world.description}</p>
        </div>
      </div>
      <div class="lan-world-header-right">
        <span class="lan-unit-status-pill tone-${wm.unitStatus.tone}" title="Compagnie-verbindingsstatus voor ${wm.unitName}">
          <span class="lan-unit-dot"></span>${wm.unitName} · ${wm.unitStatus.label}
        </span>
        <div class="lan-stat-chip">
          <span class="lan-star-filled">★</span> ${wm.earnedStars} / ${wm.maxStars}
        </div>
      </div>
    `;
    zone.appendChild(header);

    const stage = document.createElement('div');
    stage.className = 'lan-world-path-stage';

    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'lan-path-svg');
    stage.appendChild(svg);

    const nodesWrap = document.createElement('div');
    nodesWrap.className = 'lan-path-nodes';

    for (const lvl of worldLevels) {
      const unlocked = isLevelUnlocked(progress, lvl, levels);
      const completed = isLevelCompleted(progress, lvl.id);
      const stars = getLevelStars(progress, lvl.id);
      const isCurrent = unlocked && !completed && lvl.id === nextLevelId;

      const wrap = document.createElement('div');
      wrap.className = 'lan-level-node-wrap';

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.id = `lan-node-${lvl.id}`;
      btn.className = `lan-level-btn ${
        completed ? 'completed' : unlocked ? (isCurrent ? 'unlocked current' : 'unlocked') : 'locked'
      }`;
      btn.disabled = !unlocked;
      btn.title = completed
        ? `${lvl.title} — Opnieuw spelen (beste: ${stars} sterren)`
        : unlocked
          ? `${lvl.title} — Start level`
          : `Vergrendeld — haal eerst het vorige level`;
      btn.textContent = unlocked ? `${world.order}-${lvl.order}` : '🔒';

      if (unlocked) {
        btn.addEventListener('click', () => onSelectLevel(lvl.id));
      }

      const starsEl = document.createElement('div');
      starsEl.className = 'lan-node-stars';
      starsEl.innerHTML = unlocked ? renderStarsHtml(stars) : '';

      const labelEl = document.createElement('div');
      labelEl.className = 'lan-node-label';
      labelEl.textContent = lvl.title;

      const metaEl = document.createElement('div');
      metaEl.className = 'lan-node-meta';
      metaEl.textContent = completed
        ? 'Opnieuw speelbaar'
        : isCurrent
          ? 'Volgende stap'
          : unlocked
            ? 'Speelbaar'
            : 'Vergrendeld';

      wrap.append(btn, starsEl, labelEl, metaEl);
      nodesWrap.appendChild(wrap);
    }

    // Eindeloze Ticket-node
    const endlessWrap = document.createElement('div');
    endlessWrap.className = 'lan-level-node-wrap';

    const endlessBtn = document.createElement('button');
    endlessBtn.type = 'button';
    endlessBtn.id = `lan-endless-${world.id}`;
    endlessBtn.className = `lan-level-btn endless ${endlessOpen ? 'unlocked' : 'locked'}`;
    endlessBtn.disabled = !endlessOpen;
    endlessBtn.title = endlessOpen
      ? `${world.endlessTitle} — Start nieuw eindeloos ticket`
      : `Haal het laatste level van Wereld ${world.order} om Eindeloos vrij te spelen`;
    endlessBtn.textContent = endlessOpen ? '∞' : '🔒';
    if (endlessOpen) {
      endlessBtn.addEventListener('click', () => onStartEndless(world.id));
    }

    const eMeta = document.createElement('div');
    eMeta.className = 'lan-node-stars';
    eMeta.innerHTML = endlessOpen
      ? `<span style="font-size:11px;font-weight:700;color:${world.accent}">Reeks: ${wm.endlessStats.bestStreak}</span>`
      : '';

    const eLabel = document.createElement('div');
    eLabel.className = 'lan-node-label';
    eLabel.textContent = world.endlessTitle;

    const eSub = document.createElement('div');
    eSub.className = 'lan-node-meta';
    eSub.textContent = endlessOpen ? `${wm.endlessStats.solved} opgelost` : 'Vrij na Meesterproef';

    endlessWrap.append(endlessBtn, eMeta, eLabel, eSub);
    nodesWrap.appendChild(endlessWrap);

    stage.appendChild(nodesWrap);
    zone.appendChild(stage);
    main.appendChild(zone);

    requestAnimationFrame(() => {
      drawWorldPathLine(stage, svg, world.accent);
    });
  }

  root.appendChild(main);
  return root;
}

function drawWorldPathLine(stage, svg, accentColor) {
  const buttons = [...stage.querySelectorAll('.lan-level-btn')];
  if (buttons.length < 2) return;
  const stageRect = stage.getBoundingClientRect();
  if (stageRect.width === 0) return;

  svg.setAttribute('viewBox', `0 0 ${stageRect.width} ${stageRect.height}`);
  svg.innerHTML = '';

  const points = buttons.map((b) => {
    const r = b.getBoundingClientRect();
    return {
      x: r.left - stageRect.left + r.width / 2,
      y: r.top - stageRect.top + r.height / 2,
      unlocked: !b.disabled,
    };
  });

  for (let i = 0; i < points.length - 1; i++) {
    const p1 = points[i];
    const p2 = points[i + 1];
    const midX = (p1.x + p2.x) / 2;
    const d = `M ${p1.x} ${p1.y} C ${midX} ${p1.y}, ${midX} ${p2.y}, ${p2.x} ${p2.y}`;

    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', d);
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke-width', '5');
    path.setAttribute('stroke-linecap', 'round');
    if (p2.unlocked) {
      path.setAttribute('stroke', accentColor);
      path.setAttribute('opacity', '0.45');
    } else {
      path.setAttribute('stroke', '#575c47');
      path.setAttribute('stroke-dasharray', '7 7');
    }
    svg.appendChild(path);
  }
}
