export function mount({ root, props }) {
  const container = root.querySelector('.np-thumb');
  if (!container) return;

  const buttons = Array.from(container.querySelectorAll('[data-thumb-mode]'));
  const initial = props?.defaultView === 'detail' ? 'detail' : 'frame';

  function setView(mode) {
    container.dataset.view = mode;
    for (const btn of buttons) {
      btn.setAttribute('aria-pressed', String(btn.dataset.thumbMode === mode));
    }
  }

  for (const btn of buttons) {
    btn.addEventListener('click', () => {
      setView(btn.dataset.thumbMode === 'detail' ? 'detail' : 'frame');
    });
  }

  setView(initial);
}
