(async () => {
  const { tabs, current, version } = await window.studio.tabs();
  const nav = document.getElementById('tabs');
  const btns = new Map();
  tabs.forEach((t, i) => {
    const b = document.createElement('button');
    b.className = 'tab'; b.setAttribute('role', 'tab'); b.title = `${t.title} (Ctrl+${i + 1})`;
    const icon = document.createElement('img'); icon.className = 'ico'; icon.src = `./icons/${t.id}.png`; icon.alt = ''; icon.width = icon.height = 32;
    const text = document.createElement('span'); text.className = 'txt';
    const name = document.createElement('b'); name.textContent = t.title;
    const hint = document.createElement('small'); hint.textContent = t.hint;
    text.append(name, hint);
    b.append(icon, text);
    b.addEventListener('click', () => window.studio.select(t.id));
    nav.append(b); btns.set(t.id, b);
  });
  const show = (id) => btns.forEach((b, k) => b.setAttribute('aria-selected', String(k === id)));
  window.studio.onSelected(show);
  show(current);
  document.getElementById('version').textContent = 'v' + version;
})();
