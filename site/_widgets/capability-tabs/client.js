export function mount({ root, props }) {
  const tabs = Array.from(root.querySelectorAll('[role="tab"]'));
  const panels = Array.from(root.querySelectorAll('[role="tabpanel"]'));
  if (tabs.length === 0 || panels.length === 0) return;

  function selectTab(targetTab, { moveFocus = false } = {}) {
    const key = targetTab.dataset.tab;
    for (const tab of tabs) {
      const selected = tab === targetTab;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
    }
    for (const panel of panels) {
      const active = panel.dataset.panel === key;
      if (active) {
        panel.removeAttribute('hidden');
        panel.tabIndex = 0;
      } else {
        panel.hidden = 'until-found';
        panel.removeAttribute('tabindex');
      }
    }
    targetTab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (moveFocus) targetTab.focus();
  }

  for (const tab of tabs) {
    tab.addEventListener('click', () => selectTab(tab));
    tab.addEventListener('keydown', (event) => {
      const idx = tabs.indexOf(tab);
      let nextIdx = -1;
      if (event.key === 'ArrowRight') nextIdx = (idx + 1) % tabs.length;
      else if (event.key === 'ArrowLeft') nextIdx = (idx - 1 + tabs.length) % tabs.length;
      else if (event.key === 'Home') nextIdx = 0;
      else if (event.key === 'End') nextIdx = tabs.length - 1;
      if (nextIdx >= 0) {
        event.preventDefault();
        selectTab(tabs[nextIdx], { moveFocus: true });
      }
    });
  }

  for (const panel of panels) {
    panel.addEventListener('beforematch', () => {
      const matchingTab = tabs.find((t) => t.dataset.tab === panel.dataset.panel);
      if (matchingTab) selectTab(matchingTab);
    });
  }

  const initialKey = props?.defaultTab || root.querySelector('.np-tabs')?.dataset.defaultTab;
  const initialTab = tabs.find((t) => t.dataset.tab === initialKey) || tabs[0];
  if (initialTab) selectTab(initialTab);
}
