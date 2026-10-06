// Draws the overlay list; the main process calls window.render(state) on every change.
(() => {
  const MIC_OFF = '<svg viewBox="0 0 24 24"><path d="M2 2l20 20M9 9v3a3 3 0 0 0 5.1 2.1M15 9.3V5a3 3 0 0 0-5.9-.7M19 10v2a7 7 0 0 1-1 3.6M5 10v2a7 7 0 0 0 11.3 5.5M12 19v3"/></svg>';
  const HEAD_OFF = '<svg viewBox="0 0 24 24"><path d="M2 2l20 20M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 2.6-6.4M21 14v5M8.6 3.6A9 9 0 0 1 21 12"/></svg>';
  const list = document.getElementById('list');
  document.getElementById('done').onclick = () => { document.title = 'bando:done'; setTimeout(() => { document.title = 'Bando overlay'; }, 100); };
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  window.render = (s) => {
    document.body.classList.toggle('r', String(s.corner || '').endsWith('r'));
    document.body.classList.toggle('nonames', s.names === false);
    document.body.classList.toggle('arrange', !!s.arrange);
    document.body.style.setProperty('--s', s.scale || 1);
    document.body.style.setProperty('--bg', s.bg ?? 0.72);
    document.body.style.setProperty('--bright', s.bright || 1);
    list.replaceChildren(...(s.people || []).map((p) => {
      const row = el('div', 'p' + (p.speaking ? ' speaking' : ''));
      const av = el('div', 'av');
      av.style.background = p.color;
      if (p.avatar) { const img = new Image(); img.src = p.avatar; img.alt = ''; av.append(img); } else av.textContent = p.initials;
      row.append(av, el('span', 'name', p.name));
      if (p.live) row.append(el('span', 'live', 'AO VIVO'));
      if (p.muted || p.deafened) { const ic = el('span', 'ic'); ic.innerHTML = p.deafened ? HEAD_OFF : MIC_OFF; row.append(ic); }
      return row;
    }));
  };
})();
