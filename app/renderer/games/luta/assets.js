// Loads the fighting game assets (plan .specs/planos/jogo-luta.md). In the app they come from the server
// (`<origin>/luta/...`, uploaded by scripts/luta-subir.js) with the manifest hash in the URL, so Electron's
// disk cache keeps them after the first fight and a new version downloads only what changed. The training
// page and the tests point `base` at assets/jogo-luta/final on disk instead.
const cache = new Map();

function img(url) {
  if (cache.has(url)) return cache.get(url);
  const p = new Promise((res) => { const im = new Image(); im.decoding = 'async'; im.onload = () => res(im); im.onerror = () => res(null); im.src = url; });
  cache.set(url, p);
  return p;
}

export class AssetsLuta {
  constructor(base) {
    this.base = base.replace(/\/$/, '');
    this.manifest = null;
    this.atlas = {};       // slug -> { meta, paginas: [Image] }
    this.imgs = {};        // rel path -> Image
  }
  url(rel) {
    const h = this.manifest?.arquivos?.[rel]?.h;
    return `${this.base}/${rel}${h ? `?v=${h}` : ''}`;
  }
  async iniciar() {
    if (this.manifest) return;
    try { this.manifest = await (await fetch(`${this.base}/manifest.json`, { cache: 'no-cache' })).json(); } catch { this.manifest = { arquivos: {} }; }
  }
  // Everything one fight needs; onProgresso(0..1).
  async carregarLuta(slugs, mapa, onProgresso = () => {}) {
    await this.iniciar();
    const tarefas = [];
    for (const slug of new Set(slugs)) { tarefas.push(() => this.carregarAtlas(slug)); tarefas.push(() => this.carregarImg(`retratos/${slug}.webp`)); }
    for (const h of ['barra-vida', 'barra-super', 'relogio']) tarefas.push(() => this.carregarImg(`ui/hud-${h}.webp`));
    if (mapa) tarefas.push(() => this.carregarImg(`cenarios/${mapa}.webp`));
    for (const t of ['lute', 'ko', 'round-1', 'round-2', 'round-final', 'tempo', 'vitoria', 'empate', 'perfeito', 'super', 'combo']) tarefas.push(() => this.carregarImg(`ui/texto-${t}.webp`));
    for (const fx of ['impacto-leve', 'impacto-forte', 'bloqueio', 'poeira', 'super-ativacao', 'tontura', 'ko-explosao', 'fumaca-sumir']) for (let i = 1; i <= 6; i++) tarefas.push(() => this.carregarImg(`fx/comum/${fx}/${fx}_0${i}.webp`));
    // each fighter's own effects (projectiles, summons, the super's art)
    for (const slug of new Set(slugs)) for (const rel of Object.keys(this.manifest.arquivos || {})) if (rel.startsWith(`fx/${slug}/`)) tarefas.push(() => this.carregarImg(rel));
    let feitas = 0;
    await Promise.all(tarefas.map((f) => f().then(() => onProgresso(++feitas / tarefas.length))));
    return this;
  }
  async carregarImg(rel) {
    if (!this.imgs[rel]) this.imgs[rel] = await img(this.url(rel));
    return this.imgs[rel];
  }
  async carregarAtlas(slug) {
    if (this.atlas[slug]) return this.atlas[slug];
    const r = await fetch(this.url(`personagens/${slug}/atlas.json`));
    if (!r.ok) throw new Error(`atlas de ${slug}: ${r.status}`);
    const meta = await r.json();
    const paginas = await Promise.all(Array.from({ length: meta.paginas }, (_, p) => img(this.url(`personagens/${slug}/atlas-${p}.webp`))));
    this.atlas[slug] = { meta, paginas };
    return this.atlas[slug];
  }
  // Draws frame `i` of `acao` with the pivot (feet) at the current origin, in 512-frame pixels times `k`.
  desenharQuadro(g, slug, acao, i, k) {
    const a = this.atlas[slug];
    const q = a?.meta.quadros[acao]?.[i];
    if (!q) return false;
    const [p, sx, sy, sw, sh, ox, oy, ow, oh] = q;
    const im = a.paginas[p];
    if (!im) return false;
    g.drawImage(im, sx, sy, sw, sh, ox * k, oy * k, ow * k, oh * k);
    return true;
  }
  som(rel) { return this.url(`som/${rel}`); }
}
