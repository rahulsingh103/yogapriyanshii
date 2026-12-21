import type { PointerEvent } from 'react';

/** ms the page waits for the dance's chunk and the fonts before it opens without it. */
const LOAD_CAP = 2000;
/** ms: a little longer than the preloader's 0.6s fade in index.html. */
const FADE = 650;

const root = document.documentElement;
const loadDance = () => import('./flow-dance');

/** index.html chose the dance for this load (first plain homepage visit), so the Buddha is hidden. */
export const danceIsOpener = () => root.dataset.opener === 'dance';

/** Plays the dance over the sage cover. If it can't start in time, the cover fades and the page opens. */
export function playOpener() {
  const cover = document.getElementById('preloader');
  let settled = false;
  // The cover goes first: without the attribute the Buddha inside it would show again.
  const end = () => {
    cover?.remove();
    delete root.dataset.opener;
  };
  const giveUp = () => {
    if (settled) return;
    settled = true;
    root.dataset.opener = 'handoff';
    cover?.classList.add('is-done');
    window.setTimeout(end, FADE);
  };
  const cap = window.setTimeout(giveUp, LOAD_CAP);
  // A visitor who acts before the dance has started doesn't wait for it either.
  for (const type of ['pointerdown', 'wheel', 'touchmove', 'keydown']) window.addEventListener(type, giveUp, { once: true, passive: true });
  Promise.all([loadDance(), document.fonts.ready]).then(([dance]) => {
    if (settled) return;
    settled = true;
    window.clearTimeout(cap);
    if (cover) dance.playIntro(cover, end);
    else end();
  }, giveUp);
}

/** A mouse over the header logo repeats the dance in the small mark. */
export function replayOnHover(e: PointerEvent<HTMLElement>) {
  const mark = e.currentTarget.querySelector('svg');
  const allowed = window.matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)').matches;
  if (!mark || e.pointerType !== 'mouse' || !allowed || root.dataset.opener) return;
  loadDance().then((dance) => dance.replay(mark), () => {}); // Only a flourish: without its chunk the logo stays still.
}
