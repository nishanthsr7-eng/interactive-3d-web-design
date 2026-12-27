/** Keeps the masthead's highlighted link on the part of the page being read. */

import { ScrollTrigger } from '../core/scroll.js';

export function initNav() {
  const links = /** @type {HTMLAnchorElement[]} */ ([
    ...document.querySelectorAll('.masthead__nav a[href^="#"]'),
  ]);
  const show = (hash) => {
    for (const a of links) {
      const on = a.hash === hash;
      a.classList.toggle('is-current', on);
      if (on) a.setAttribute('aria-current', 'true');
      else a.removeAttribute('aria-current');
    }
  };
  // Each link after the first owns the page from its section down to the next one's.
  links.slice(1).forEach((a, i) => {
    ScrollTrigger.create({
      trigger: a.hash,
      start: 'top 50%',
      onEnter: () => show(a.hash),
      onLeaveBack: () => show(links[i].hash),
    });
  });
  show(links[0]?.hash);
}
