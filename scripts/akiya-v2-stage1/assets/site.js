'use strict';

const menu = document.querySelector('.mobile-menu');
if (menu) {
  const toggle = menu.querySelector('summary');
  const desktop = matchMedia('(min-width: 1024px)');
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && menu.open) { menu.open = false; toggle.focus(); }
  });
  document.addEventListener('click', (event) => {
    if (menu.open && !menu.contains(event.target)) menu.open = false;
  });
  desktop.addEventListener('change', () => { if (desktop.matches) menu.open = false; });
  window.addEventListener('pagehide', () => { menu.open = false; });
}
function replaceMissingImage(image) {
  if (image.closest('.media-frame')) {
    const replacement = document.createElement('span');
    replacement.className = 'media-unavailable';
    replacement.textContent = image.alt || '画像を表示できません';
    image.replaceWith(replacement);
    return;
  }
  image.hidden = true;
}
for (const image of document.querySelectorAll('img')) {
  if (image.complete && !image.naturalWidth) replaceMissingImage(image);
  else image.addEventListener('error', () => replaceMissingImage(image), { once: true });
}
