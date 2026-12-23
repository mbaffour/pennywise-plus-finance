'use strict';
// art.js   |   The 3D rank coins and award medals, modelled and rendered in Blender (tools/art/).
// The same file and art/ folder ship in PennyWise+ and PennyWise+ Finance: change both together.

const Art = (() => {
  const slug = (name) => name.toLowerCase().replace(/\s+/g, '-');
  const coin = (name, cls = '') => `<img class="art-coin ${cls}" src="./art/coin-${slug(name)}.webp" alt="" width="320" height="320" decoding="async">`;

  // A coin that spins when it appears, and again when pressed.
  const spinner = (name) => `<button type="button" class="art-spin" data-spin="${slug(name)}" aria-label="Spin the ${name} coin">${coin(name)}<i aria-hidden="true"></i></button>`;

  // `icon` is the icon's own markup. It sits on the flat middle of the medal.
  const medal = (metal, icon, cls = '') => `<span class="art-medal ${metal} ${cls}" style="background-image:url(./art/medal-${metal}.webp)" aria-hidden="true">${icon}</span>`;

  // The frames are one wide picture. If it cannot be loaded, the still coin stays, so nothing goes missing.
  function spin(el) {
    if (!el || el.classList.contains('on') || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const url = `./art/spin-${el.dataset.spin}.webp`, img = new Image(), strip = el.querySelector('i');
    img.onload = () => {
      if (!el.isConnected || el.classList.contains('on')) return;
      strip.style.backgroundImage = `url(${url})`; el.classList.add('on');
      strip.addEventListener('animationend', () => { el.classList.remove('on'); strip.style.backgroundImage = ''; }, { once: true });
    };
    img.src = url;
  }
  document.addEventListener('click', (e) => { const el = e.target.closest?.('.art-spin'); if (el) spin(el); });
  return { coin, spinner, medal, spin, slug };
})();
