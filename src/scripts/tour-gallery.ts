/**
 * Lightbox of a tour gallery: a native <dialog> (focus stays inside, Esc closes), arrows and the Left/Right keys move,
 * the focus goes back to the photo that was opened. No library. Does nothing on a page without a gallery.
 */
const root = document.querySelector<HTMLElement>('[data-lp-gallery]');
const dialog = root?.querySelector<HTMLDialogElement>('[data-lp-lightbox]');
if (root && dialog) {
  const openers = Array.from(root.querySelectorAll<HTMLButtonElement>('.lp-gallery__open'));
  const img = dialog.querySelector<HTMLImageElement>('.lp-lightbox__img')!;
  const count = dialog.querySelector<HTMLElement>('.lp-lightbox__count')!;
  let index = 0;
  let opener: HTMLElement | null = null;

  const show = (i: number) => {
    index = (i + openers.length) % openers.length;
    const src = openers[index].querySelector('img');
    img.src = src?.currentSrc || src?.src || '';
    img.alt = src?.alt ?? '';
    count.textContent = `${index + 1} / ${openers.length}`;
  };
  const open = (i: number, from: HTMLElement) => {
    opener = from;
    show(i);
    if (!dialog.open) dialog.showModal();
    dialog.querySelector<HTMLElement>('.lp-lightbox__close')?.focus();
  };
  const close = () => { if (dialog.open) dialog.close(); };

  openers.forEach((b, i) => b.addEventListener('click', () => open(i, b)));
  dialog.addEventListener('click', (e) => {
    const act = (e.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset.act;
    if (act === 'close') close();
    else if (act === 'prev') show(index - 1);
    else if (act === 'next') show(index + 1);
    else if (e.target === dialog) close(); // click on the dark backdrop
  });
  dialog.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') { e.preventDefault(); show(index - 1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); show(index + 1); }
  });
  dialog.addEventListener('close', () => { img.removeAttribute('src'); opener?.focus(); });
}
