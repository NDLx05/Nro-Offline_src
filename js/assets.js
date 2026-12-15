(() => {
  'use strict';

  const NRO = (window.NRO = window.NRO || {});

  // Official NRO CharInfo frame table (1x logical pixels relative to foot (0,0), facing right)
  // [headFrame, hx, hy, legFrame, lx, ly, bodyFrame, bx, by]
  const CHAR_INFO = {
    stand0:  [0, -13, -34, 1,  -8, -11,  1,  -9, -18],
    stand1:  [0, -13, -33, 1,  -8, -11,  1,  -9, -17],
    walk0:   [0, -13, -33, 2,  -7, -12,  2,  -8, -17],
    walk1:   [0, -13, -34, 3, -11, -10,  3, -10, -18],
    walk2:   [0, -13, -33, 4,  -7, -11,  4,  -8, -17],
    walk3:   [0, -13, -34, 5, -11, -11,  5,  -9, -18],
    jump:    [0, -13, -36, 7,  -8, -15,  7, -12, -21],
    fly:     [0, -11, -33, 9, -15, -12, 10, -12, -19],
    fall:    [0, -13, -35, 8,  -8, -17,  6,  -8, -20],
    charge:  [0, -13, -33, 0,  -9, -12,  0,  -9, -18],
    attack1: [0, -12, -33, 1,  -8, -11,  8, -11, -21],
    attack2: [0, -11, -33, 1,  -8, -11, 11, -11, -20],
    hurt:    [1, -13, -33, 1,  -8, -11,  1,  -9, -18],
  };

  const Assets = {
    data: null,
    bosses: [],
    mapsTiles: null,
    terrain: {},
    iconsAtlas: null,
    tilesAtlas: null,
    bgItemsAtlas: null,
    skiesAtlas: null,
    mobsAtlas: null,
    iconPages: [],
    iconPagePromises: new Map(),
    pendingIconCanvases: new Map(),
    tileSheet: null,
    tileSheetPromise: null,
    bgItemPages: [],
    bgItemPromises: new Map(),
    skyPages: [],
    skyPromises: new Map(),
    mobPages: [],
    mobPromises: new Map(),
    mapsById: new Map(),
    npcsById: new Map(),
    mobsById: new Map(),
    itemsById: new Map(),
    shopsById: new Map(),
    shopsByNpcId: new Map(),
    mobFallbackMap: { '28': '4', '29': '5', '30': '6' },
    skyCacheByKey: new Map(),
    CHAR_INFO,

    loadImage(url) {
      return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error(`Không tải được ảnh ${url}`));
        img.src = url;
      });
    },

    async loadAll(onProgress) {
      const totalInitial = 13;
      let done = 0;
      const tick = (label) => {
        done++;
        if (onProgress) onProgress(Math.min(99, Math.round((done / totalInitial) * 100)), label);
      };

      const fetchJson = async (url, label) => {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status} khi tải ${url}`);
        const json = await res.json();
        tick(label);
        return json;
      };

      const [data, bosses, mapsTiles, iconsAtlas, tilesAtlas, bgItemsAtlas, skiesAtlas, mobsAtlas] = await Promise.all([
        fetchJson('./data/game_data.json', 'Đang tải bản đồ, vật phẩm & bộ phận nhân vật...'),
        fetchJson('./data/bosses.json', 'Đang tải 67 Boss từ BossesData...'),
        fetchJson('./data/maps_tiles.json', 'Đang tải lưới tile & vật thể 149 bản đồ...'),
        fetchJson('./assets/icons_atlas.json', 'Đang tải danh mục 6.365 icon HD...'),
        fetchJson('./assets/tiles_atlas.json', 'Đang tải danh mục 31 bộ tileset...'),
        fetchJson('./assets/bgitems_atlas.json', 'Đang tải danh mục 346 vật thể nền...'),
        fetchJson('./assets/skies_atlas.json', 'Đang tải danh mục nền trời & cảnh quan...'),
        fetchJson('./assets/mobs_atlas.json', 'Đang tải danh mục 79 quái vật động...'),
      ]);

      this.data = data;
      this.bosses = bosses;
      this.mapsTiles = mapsTiles;
      this.terrain = mapsTiles.maps || {};
      this.iconsAtlas = iconsAtlas;
      this.tilesAtlas = tilesAtlas;
      this.bgItemsAtlas = bgItemsAtlas;
      this.skiesAtlas = skiesAtlas;
      this.mobsAtlas = mobsAtlas;

      for (const mp of data.maps) this.mapsById.set(mp.id, mp);
      for (const np of data.npcs) this.npcsById.set(np.id, np);
      for (const mb of data.mobs) this.mobsById.set(mb.id, mb);
      for (const it of data.items) this.itemsById.set(it.id, it);
      for (const sh of data.shops) {
        this.shopsById.set(sh.id, sh);
        if (!this.shopsByNpcId.has(sh.npcId)) this.shopsByNpcId.set(sh.npcId, []);
        this.shopsByNpcId.get(sh.npcId).push(sh);
      }

      // Priority pages loaded before gameplay opens
      const prioIconCount = Math.max(1, Math.min(iconsAtlas.pages.length, iconsAtlas.priorityPages || 2));
      const tasks = [];
      for (let i = 0; i < prioIconCount; i++) {
        tasks.push(this.ensureIconPage(i).then(() => tick(`Đang nạp gói icon HD ${i + 1}/${prioIconCount}...`)));
      }
      tasks.push(this.ensureBgItemPage(0).then(() => tick('Đang nạp vật thể bản đồ HD...')));
      tasks.push(this.ensureSkyPage(0).then(() => tick('Đang nạp bầu trời & mây núi...')));
      tasks.push(this.ensureMobPage(0).then(() => tick('Đang nạp hoạt ảnh 79 quái vật...')));
      tasks.push(this.ensureTileSheet().then(() => tick('Đang nạp 31 bộ gạch nền HD...')));

      await Promise.all(tasks);
      if (onProgress) onProgress(100, 'Hoàn tất!');

      // Quietly prefetch remaining non-blocking WebP pages in background
      this.prefetchRemaining();
    },

    async prefetchRemaining() {
      const queues = [];
      for (let i = 0; i < (this.iconsAtlas?.pages?.length || 0); i++) {
        if (!this.iconPages[i]) queues.push(() => this.ensureIconPage(i));
      }
      for (let i = 0; i < (this.bgItemsAtlas?.pages?.length || 0); i++) {
        if (!this.bgItemPages[i]) queues.push(() => this.ensureBgItemPage(i));
      }
      for (let i = 0; i < (this.skiesAtlas?.pages?.length || 0); i++) {
        if (!this.skyPages[i]) queues.push(() => this.ensureSkyPage(i));
      }
      for (let i = 0; i < (this.mobsAtlas?.pages?.length || 0); i++) {
        if (!this.mobPages[i]) queues.push(() => this.ensureMobPage(i));
      }
      for (const fn of queues) {
        try {
          await fn();
        } catch {
          // ignore transient prefetch hiccups; on-demand loaders retry cleanly
        }
      }
    },

    ensureIconPage(pageIdx) {
      if (this.iconPages[pageIdx]) return Promise.resolve(this.iconPages[pageIdx]);
      if (this.iconPagePromises.has(pageIdx)) return this.iconPagePromises.get(pageIdx);
      const rel = this.iconsAtlas?.pages?.[pageIdx];
      if (!rel) return Promise.resolve(null);
      const p = this.loadImage(`./assets/${rel}`)
        .then((img) => {
          this.iconPages[pageIdx] = img;
          const waiting = this.pendingIconCanvases.get(pageIdx);
          if (waiting && waiting.length) {
            this.pendingIconCanvases.delete(pageIdx);
            for (const entry of waiting) {
              if (entry.canvas && entry.canvas.isConnected !== false) {
                this.renderIconCanvas(entry.canvas, entry.iconId, entry.maxSize);
              }
            }
          }
          return img;
        })
        .catch(() => null)
        .finally(() => this.iconPagePromises.delete(pageIdx));
      this.iconPagePromises.set(pageIdx, p);
      return p;
    },

    ensureTileSheet() {
      if (this.tileSheet) return Promise.resolve(this.tileSheet);
      if (this.tileSheetPromise) return this.tileSheetPromise;
      const rel = this.tilesAtlas?.file;
      if (!rel) return Promise.resolve(null);
      const p = this.loadImage(`./assets/${rel}`)
        .then((img) => {
          this.tileSheet = img;
          return img;
        })
        .catch(() => null)
        .finally(() => { this.tileSheetPromise = null; });
      this.tileSheetPromise = p;
      return p;
    },

    ensureBgItemPage(pageIdx) {
      if (this.bgItemPages[pageIdx]) return Promise.resolve(this.bgItemPages[pageIdx]);
      if (this.bgItemPromises.has(pageIdx)) return this.bgItemPromises.get(pageIdx);
      const rel = this.bgItemsAtlas?.pages?.[pageIdx];
      if (!rel) return Promise.resolve(null);
      const p = this.loadImage(`./assets/${rel}`)
        .then((img) => {
          this.bgItemPages[pageIdx] = img;
          return img;
        })
        .catch(() => null)
        .finally(() => this.bgItemPromises.delete(pageIdx));
      this.bgItemPromises.set(pageIdx, p);
      return p;
    },

    ensureSkyPage(pageIdx) {
      if (this.skyPages[pageIdx]) return Promise.resolve(this.skyPages[pageIdx]);
      if (this.skyPromises.has(pageIdx)) return this.skyPromises.get(pageIdx);
      const rel = this.skiesAtlas?.pages?.[pageIdx];
      if (!rel) return Promise.resolve(null);
      const p = this.loadImage(`./assets/${rel}`)
        .then((img) => {
          this.skyPages[pageIdx] = img;
          return img;
        })
        .catch(() => null)
        .finally(() => this.skyPromises.delete(pageIdx));
      this.skyPromises.set(pageIdx, p);
      return p;
    },

    ensureMobPage(pageIdx) {
      if (this.mobPages[pageIdx]) return Promise.resolve(this.mobPages[pageIdx]);
      if (this.mobPromises.has(pageIdx)) return this.mobPromises.get(pageIdx);
      const rel = this.mobsAtlas?.pages?.[pageIdx];
      if (!rel) return Promise.resolve(null);
      const p = this.loadImage(`./assets/${rel}`)
        .then((img) => {
          this.mobPages[pageIdx] = img;
          return img;
        })
        .catch(() => null)
        .finally(() => this.mobPromises.delete(pageIdx));
      this.mobPromises.set(pageIdx, p);
      return p;
    },

    ensureMapAssets(mapId) {
      const m = this.mapsTiles?.maps?.[String(mapId)];
      if (!m) return;
      this.ensureTileSheet();
      const bgTemplates = this.mapsTiles.bgTemplates || [];
      const bgPagesNeeded = new Set();
      for (const item of m.bgItems || []) {
        const tpl = bgTemplates[item[0]];
        if (!tpl) continue;
        const f = this.bgItemsAtlas?.frames?.[String(tpl[0])];
        if (f) bgPagesNeeded.add(f[0]);
      }
      for (const p of bgPagesNeeded) this.ensureBgItemPage(p);

      // Ensure sky pages for this map
      const layers = this.resolveSkyLayers(m.bgId, m.bgType, this.mapsById.get(Number(mapId))?.planet ?? 0);
      for (const lay of layers) {
        this.ensureSkyPage(lay.rect[0]);
      }
    },

    getIconRect(iconId) {
      if (!this.iconsAtlas || iconId == null || iconId <= 0) return null;
      return this.iconsAtlas.frames[String(iconId)] || null;
    },

    drawIcon(ctx, iconId, cx, cy, scale = 1, flip = false) {
      const f = this.getIconRect(iconId);
      if (!f) return null;
      const [pageIdx, sx, sy, sw, sh] = f;
      const sheet = this.iconPages[pageIdx];
      if (!sheet) {
        this.ensureIconPage(pageIdx);
        return null;
      }
      const dw = (sw / 2) * scale;
      const dh = (sh / 2) * scale;
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.translate(cx, cy);
      if (flip) ctx.scale(-1, 1);
      ctx.drawImage(sheet, sx, sy, sw, sh, -dw / 2, -dh / 2, dw, dh);
      ctx.restore();
      return { w: dw, h: dh };
    },

    renderIconCanvas(canvas, iconId, maxSize = 40) {
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const f = this.getIconRect(iconId);
      if (!f) {
        ctx.fillStyle = '#94a3b8';
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('?', canvas.width / 2, canvas.height / 2);
        return;
      }
      const [pageIdx, sx, sy, sw, sh] = f;
      const sheet = this.iconPages[pageIdx];
      if (!sheet) {
        if (!this.pendingIconCanvases.has(pageIdx)) this.pendingIconCanvases.set(pageIdx, []);
        this.pendingIconCanvases.get(pageIdx).push({ canvas, iconId, maxSize });
        this.ensureIconPage(pageIdx);
        return;
      }
      const ratio = Math.min(maxSize / sw, maxSize / sh, 1.5);
      const dw = Math.max(1, Math.round(sw * ratio));
      const dh = Math.max(1, Math.round(sh * ratio));
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(
        sheet,
        sx,
        sy,
        sw,
        sh,
        Math.round((canvas.width - dw) / 2),
        Math.round((canvas.height - dh) / 2),
        dw,
        dh
      );
    },

    makeIconEl(iconId, size = 38) {
      const c = document.createElement('canvas');
      c.width = size;
      c.height = size;
      this.renderIconCanvas(c, iconId, size - 2);
      return c;
    },

    resolvePartFrame(partId, frameIdx, fallbackIdx = 0) {
      if (partId == null || partId < 0) return null;
      const entry = this.data?.parts?.[String(partId)];
      if (!entry) return null;
      const framesObj = entry[1];
      if (!framesObj) return null;

      const check = (idx) => {
        const fr = framesObj[String(idx)];
        if (!fr || fr[0] <= 0) return null;
        return this.getIconRect(fr[0]) ? fr : null;
      };

      let found = check(frameIdx) || check(fallbackIdx) || check(1) || check(0);
      if (found) return found;
      for (const k of Object.keys(framesObj)) {
        found = check(k);
        if (found) return found;
      }
      return null;
    },

    drawCharParts(ctx, headPartId, bodyPartId, legPartId, footX, footY, facing = 1, poseOrFrame = 'stand0', opts = {}) {
      // Allow both string poses ('stand0', 'walk2', 'fly', ...) and numeric walkFrame (0/1)
      let poseName = 'stand0';
      if (typeof poseOrFrame === 'string' && CHAR_INFO[poseOrFrame]) {
        poseName = poseOrFrame;
      } else if (typeof poseOrFrame === 'number') {
        poseName = poseOrFrame === 0 ? 'stand0' : 'walk1';
      }
      const realOpts = typeof opts === 'object' && opts !== null ? opts : {};
      const scale = realOpts.scale || 1;
      const ci = CHAR_INFO[poseName] || CHAR_INFO.stand0;

      // Single-part NPC (e.g., NPC 5 Con mèo has head=75, body=-1, leg=-1)
      if (headPartId >= 0 && (bodyPartId == null || bodyPartId < 0) && (legPartId == null || legPartId < 0)) {
        const fr = this.resolvePartFrame(headPartId, 0, 1);
        const r = fr ? this.getIconRect(fr[0]) : null;
        if (r) {
          const [pageIdx, sx, sy, sw, sh] = r;
          const sheet = this.iconPages[pageIdx];
          if (!sheet) {
            this.ensureIconPage(pageIdx);
            return footY - 40 * scale;
          }
          const dw = (sw / 2) * scale;
          const dh = (sh / 2) * scale;
          ctx.save();
          ctx.translate(footX, footY);
          ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
          ctx.beginPath();
          ctx.ellipse(0, 1, Math.max(12, dw * 0.45), 4.5 * scale, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.scale(facing, 1);
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(sheet, sx, sy, sw, sh, -dw / 2, -dh, dw, dh);
          ctx.restore();
          return footY - dh;
        }
      }

      const hPart = this.resolvePartFrame(headPartId, ci[0], 0);
      const lPart = this.resolvePartFrame(legPartId, ci[3], 1);
      const bPart = this.resolvePartFrame(bodyPartId, ci[6], 1);

      const hr = hPart ? this.getIconRect(hPart[0]) : null;
      const lr = lPart ? this.getIconRect(lPart[0]) : null;
      const br = bPart ? this.getIconRect(bPart[0]) : null;

      if (!hr && !br && !lr) {
        ctx.save();
        ctx.fillStyle = realOpts.auraColor || '#f59e0b';
        ctx.beginPath();
        ctx.ellipse(footX, footY - 22 * scale, 11 * scale, 20 * scale, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        return footY - 42 * scale;
      }

      ctx.save();
      ctx.translate(footX, footY);

      // Ground shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.30)';
      ctx.beginPath();
      ctx.ellipse(0, 1, 14 * scale, 4.5 * scale, 0, 0, Math.PI * 2);
      ctx.fill();

      // Aura glow (SSJ / Charging / Boss)
      if (realOpts.auraColor) {
        const pulse = 1 + Math.sin(performance.now() * 0.01) * 0.12;
        const grad = ctx.createRadialGradient(0, -24 * scale, 4, 0, -24 * scale, 36 * scale * pulse);
        grad.addColorStop(0, realOpts.auraColor);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(0, -24 * scale, 28 * scale * pulse, 40 * scale * pulse, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.scale(facing * scale, scale);
      ctx.imageSmoothingEnabled = false;

      // Optional FlagBag behind back
      if (realOpts.flagIconId && this.getIconRect(realOpts.flagIconId)) {
        const fr = this.getIconRect(realOpts.flagIconId);
        const fSheet = this.iconPages[fr[0]];
        if (fSheet) {
          const fdw = fr[3] / 2;
          const fdh = fr[4] / 2;
          ctx.drawImage(fSheet, fr[1], fr[2], fr[3], fr[4], -18 - fdw / 2, -34 - fdh / 2, fdw, fdh);
        } else {
          this.ensureIconPage(fr[0]);
        }
      }

      let minLocalY = -36;
      const drawAt = (pi, rect, cx, cy) => {
        if (!pi || !rect) return;
        const [pageIdx, sx, sy, sw, sh] = rect;
        const sheet = this.iconPages[pageIdx];
        if (!sheet) {
          this.ensureIconPage(pageIdx);
          return;
        }
        const dw = sw / 2;
        const dh = sh / 2;
        const dx = cx + (pi[1] || 0);
        const dy = cy + (pi[2] || 0);
        if (dy < minLocalY) minLocalY = dy;
        ctx.drawImage(sheet, sx, sy, sw, sh, dx, dy, dw, dh);
      };

      // Exact NRO draw order: Leg -> Body -> Head
      drawAt(lPart, lr, ci[4], ci[5]);
      drawAt(bPart, br, ci[7], ci[8]);
      drawAt(hPart, hr, ci[1], ci[2]);

      ctx.restore();
      return footY + minLocalY * scale;
    },

    drawSpecialNpc(ctx, npcTpl, x, y, now) {
      if (!npcTpl) return y - 40;
      if (npcTpl.id === 6) {
        // Khu vực signpost: real HD caycot sprite + cyan glow ring
        const r = this.skiesAtlas?.frames?.caycot;
        ctx.save();
        ctx.translate(x, y);
        const pulse = 0.8 + Math.sin(now * 0.005) * 0.2;
        const grad = ctx.createRadialGradient(0, -18, 2, 0, -18, 22);
        grad.addColorStop(0, `rgba(56, 189, 248, ${0.32 * pulse})`);
        grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, -18, 22, 0, Math.PI * 2);
        ctx.fill();

        if (r && this.skyPages[r[0]]) {
          const [p, sx, sy, sw, sh, sd] = r;
          const dw = sw / (sd || 2);
          const dh = sh / (sd || 2);
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(this.skyPages[p], sx, sy, sw, sh, -dw / 2, -dh, dw, dh);
          ctx.restore();
          return y - dh;
        } else if (r) {
          this.ensureSkyPage(r[0]);
        }
        // Fallback crisp signpost if skyPage still downloading
        ctx.fillStyle = '#92400e';
        ctx.fillRect(-3, -34, 6, 34);
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(-13, -32, 26, 12);
        ctx.restore();
        return y - 38;
      }

      if (npcTpl.id === 50) {
        // Quả trứng Mabư
        ctx.save();
        ctx.translate(x, y);
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.beginPath();
        ctx.ellipse(0, 1, 16, 5, 0, 0, Math.PI * 2);
        ctx.fill();
        const grad = ctx.createRadialGradient(-4, -22, 2, 0, -18, 18);
        grad.addColorStop(0, '#fbcfe8');
        grad.addColorStop(0.6, '#ec4899');
        grad.addColorStop(1, '#831843');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(0, -17, 13, 17, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#4c0519';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.restore();
        return y - 36;
      }

      if (npcTpl.id === 51) {
        // Dưa hấu
        ctx.save();
        ctx.translate(x, y);
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.beginPath();
        ctx.ellipse(0, 1, 14, 4, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#16a34a';
        ctx.beginPath();
        ctx.ellipse(0, -11, 13, 11, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#14532d';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-5, -21); ctx.quadraticCurveTo(-8, -11, -5, -1);
        ctx.moveTo(0, -22); ctx.quadraticCurveTo(0, -11, 0, 0);
        ctx.moveTo(5, -21); ctx.quadraticCurveTo(8, -11, 5, -1);
        ctx.stroke();
        ctx.restore();
        return y - 28;
      }

      return this.drawCharParts(ctx, npcTpl.head, npcTpl.body, npcTpl.leg, x, y, 1, 'stand0', { scale: 1 });
    },

    resolveSkyLayers(bgId, bgType, planet) {
      const key = `${bgId}_${bgType}_${planet}`;
      if (this.skyCacheByKey.has(key)) return this.skyCacheByKey.get(key);

      const frames = this.skiesAtlas?.frames || {};
      const skyColors = this.skiesAtlas?.skyColors || {};
      let effBgId = bgId >= 0 ? bgId : planet === 1 ? 5 : planet === 2 ? 8 : 0;

      const tryFind = (bid, bt) => {
        const out = [];
        for (let l = 0; l <= 4; l++) {
          const candVariant = bt > 0 ? `b${bid}${l}-${bt}` : null;
          const candBase = `b${bid}${l}`;
          const name = candVariant && frames[candVariant] ? candVariant : (frames[candBase] ? candBase : null);
          if (name) {
            out.push({ layer: l, name, rect: frames[name], colors: skyColors[name] || [null, null] });
          }
        }
        return out;
      };

      let layers = tryFind(effBgId, bgType);
      if (!layers.length) {
        layers = tryFind(planet === 1 ? 5 : planet === 2 ? 8 : 0, 0);
      }
      this.skyCacheByKey.set(key, layers);
      return layers;
    },

    drawSkyBg(ctx, bgId, bgType, planet, W, H, camX, groundScreenY, now, shenronActive) {
      const layers = this.resolveSkyLayers(bgId, bgType, planet);
      const frames = this.skiesAtlas?.frames || {};

      // Determine top sky fill color & bottom earth/horizon color
      const topLay = layers.length ? layers[layers.length - 1] : null;
      const botLay = layers.length ? layers[0] : null;
      const topColor = shenronActive
        ? '#020617'
        : topLay?.colors?.[0] || (planet === 1 ? '#0ea5e9' : planet === 2 ? '#c2410c' : '#21b7f9');
      const midColor = shenronActive
        ? '#064e3b'
        : topLay?.colors?.[1] || (planet === 1 ? '#99f6e4' : planet === 2 ? '#fed7aa' : '#67d1fb');
      const groundFill = botLay?.colors?.[1] || (planet === 1 ? '#134e4a' : planet === 2 ? '#7c2d12' : '#155e1d');

      const horizonY = Math.max(H * 0.42, Math.min(H * 0.88, groundScreenY));
      if (topLay?.colors?.[0] && !shenronActive) {
        // Exact top edge color above parallax sky layer for zero horizontal seam
        ctx.fillStyle = topColor;
        ctx.fillRect(0, 0, W, horizonY);
      } else {
        const skyGrad = ctx.createLinearGradient(0, 0, 0, Math.max(200, horizonY));
        skyGrad.addColorStop(0, topColor);
        skyGrad.addColorStop(1, midColor);
        ctx.fillStyle = skyGrad;
        ctx.fillRect(0, 0, W, horizonY);
      }
      ctx.fillStyle = groundFill;
      ctx.fillRect(0, horizonY - 2, W, H - horizonY + 2);

      // Scale sky images crisply so they fit modern wide viewports proportionally
      const bgScale = Math.max(0.72, Math.min(1.1, W / 1200));

      // Detect whether lower layers stack vertically edge-to-edge (e.g., Dao Kame b20..b24)
      const isVerticalStack = layers.length >= 3 && layers[0]?.colors?.[0] && layers[1]?.colors?.[0];

      const drawTiledLayer = (lay, yTop, speed) => {
        const [pageIdx, sx, sy, sw, sh] = lay.rect;
        const sheet = this.skyPages[pageIdx];
        if (!sheet) {
          this.ensureSkyPage(pageIdx);
          return;
        }
        const dw = Math.max(1, Math.round(sw * bgScale));
        const dh = Math.max(1, Math.round(sh * bgScale));
        const offset = -(((camX * speed) % dw + dw) % dw);
        ctx.imageSmoothingEnabled = false;
        for (let x = offset; x < W; x += dw) {
          ctx.drawImage(sheet, sx, sy, sw, sh, Math.floor(x), Math.floor(yTop), dw + 1, dh);
        }
      };

      if (layers.length) {
        if (isVerticalStack) {
          let curBottom = horizonY + Math.round(28 * bgScale);
          for (let i = 0; i < layers.length; i++) {
            const lay = layers[i];
            const dh = Math.round(lay.rect[4] * bgScale);
            const speed = Math.max(0.04, 0.34 - lay.layer * 0.07);
            const yTop = curBottom - dh;
            drawTiledLayer(lay, yTop, speed);
            curBottom = yTop + 1;
          }
        } else {
          // Draw from farthest sky (highest index) forward to nearest forest/hills (layer 0)
          for (let i = layers.length - 1; i >= 0; i--) {
            const lay = layers[i];
            const dh = Math.round(lay.rect[4] * bgScale);
            const speed = Math.max(0.05, 0.34 - lay.layer * 0.08);
            let yTop;
            if (i === layers.length - 1 && lay.colors?.[0]) {
              // Full opaque top sky band positioned above mountains; top edge matches solid topColor above
              const base0H = Math.round((layers[0]?.rect?.[4] || 140) * bgScale);
              yTop = horizonY - base0H * 0.65 - dh * 0.85;
              if (yTop + dh < horizonY) {
                ctx.fillStyle = lay.colors[1] || midColor;
                ctx.fillRect(0, yTop + dh - 2, W, horizonY - (yTop + dh) + 4);
              }
            } else {
              const lift = lay.layer * Math.round(14 * bgScale);
              yTop = horizonY + Math.round(18 * bgScale) - dh - lift;
            }
            drawTiledLayer(lay, yTop, speed);
          }
        }
      }

      // Real Sun / Moon / Triple Suns
      if (shenronActive) {
        ctx.fillStyle = 'rgba(2, 10, 22, 0.56)';
        ctx.fillRect(0, 0, W, H);
        const rongRect = frames.myTexture2drong;
        if (rongRect && this.skyPages[rongRect[0]]) {
          const [p, sx, sy, sw, sh] = rongRect;
          const dw = sw * 1.65;
          const dh = sh * 1.65;
          const cx = W * 0.5;
          const cy = H * 0.36 + Math.sin(now * 0.003) * 8;
          const glow = ctx.createRadialGradient(cx, cy, 8, cx, cy, 130);
          glow.addColorStop(0, 'rgba(250, 204, 21, 0.42)');
          glow.addColorStop(1, 'rgba(250, 204, 21, 0)');
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(cx, cy, 130, 0, Math.PI * 2);
          ctx.fill();
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(this.skyPages[p], sx, sy, sw, sh, cx - dw / 2, cy - dh / 2, dw, dh);
        } else {
          ctx.fillStyle = '#fde047';
          ctx.font = 'bold 20px "Be Vietnam Pro", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('RỒNG THẦN ĐÃ XUẤT HIỆN!', W * 0.5, H * 0.24);
        }
      } else {
        const sunName = frames[`sun${bgId}`] ? `sun${bgId}` : planet === 1 ? 'sun5' : planet === 2 ? 'sun8' : 'sun0';
        const sunR = frames[sunName];
        if (sunR && this.skyPages[sunR[0]]) {
          const dw = sunR[3] * bgScale;
          const dh = sunR[4] * bgScale;
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(this.skyPages[sunR[0]], sunR[1], sunR[2], sunR[3], sunR[4], W * 0.78 - camX * 0.04, H * 0.14, dw, dh);
        }
        // Subtle drifting real clouds (bright cl0/cl2 on sunny maps; cl1 storm cloud only on dark/Xayda maps)
        const cloudNames = (planet === 2 || bgId >= 8) ? ['cl0', 'cl1', 'cl2'] : ['cl0', 'cl2'];
        for (let c = 0; c < cloudNames.length; c++) {
          const cr = frames[cloudNames[c]];
          if (!cr || !this.skyPages[cr[0]]) continue;
          const dw = cr[3] * bgScale * 0.8;
          const dh = cr[4] * bgScale * 0.8;
          const cx = ((W * (0.2 + c * 0.36) - camX * 0.06 + now * 0.008 * (c + 1)) % (W + 240)) - 120;
          const cy = H * (0.1 + (c % 2) * 0.07);
          ctx.save();
          ctx.globalAlpha = 0.72;
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(this.skyPages[cr[0]], cr[1], cr[2], cr[3], cr[4], cx, cy, dw, dh);
          ctx.restore();
        }
      }
    },

    decodeMapGrid(mapTile) {
      if (mapTile._grid) return mapTile._grid;
      const total = mapTile.tmw * mapTile.tmh;
      const grid = new Uint16Array(total);
      const rle = mapTile.rle || [];
      let pos = 0;
      for (let i = 0; i < rle.length && pos < total; i += 2) {
        const val = rle[i];
        const cnt = rle[i + 1];
        const end = Math.min(total, pos + cnt);
        while (pos < end) grid[pos++] = val;
      }
      mapTile._grid = grid;
      return grid;
    },

    drawTileMap(ctx, mapTile, camX, camY, viewW, viewH) {
      if (!mapTile) return;
      const key = String(mapTile.tileId || 1);
      const setInfo = this.tilesAtlas?.sets?.[key];
      const sheet = this.tileSheet;
      if (!setInfo) return;
      if (!sheet) {
        this.ensureTileSheet();
        return;
      }
      const grid = this.decodeMapGrid(mapTile);
      const tmw = mapTile.tmw;
      const tmh = mapTile.tmh;
      const c0 = Math.max(0, Math.floor(camX / 24) - 1);
      const c1 = Math.min(tmw - 1, Math.ceil((camX + viewW) / 24) + 1);
      const r0 = Math.max(0, Math.floor(camY / 24) - 1);
      const r1 = Math.min(tmh - 1, Math.ceil((camY + viewH) / 24) + 1);
      const cols = this.tilesAtlas?.cols || 32;
      const tmap = setInfo.map;

      ctx.imageSmoothingEnabled = false;
      for (let r = r0; r <= r1; r++) {
        const rowOff = r * tmw;
        const dy = r * 24;
        for (let c = c0; c <= c1; c++) {
          const tid = grid[rowOff + c];
          if (!tid) continue;
          const cell = tmap[String(tid)];
          if (cell == null) continue;
          const sx = (cell % cols) * 48;
          const sy = Math.floor(cell / cols) * 48;
          ctx.drawImage(sheet, sx, sy, 48, 48, c * 24, dy, 24, 24);
        }
      }
    },

    drawBgItem(ctx, bgTplId, bx, by) {
      const tpl = this.mapsTiles?.bgTemplates?.[bgTplId];
      if (!tpl) return;
      const [imgId, , dx, dy] = tpl;
      const rect = this.bgItemsAtlas?.frames?.[String(imgId)];
      if (!rect) return;
      const [pageIdx, sx, sy, sw, sh] = rect;
      const sheet = this.bgItemPages[pageIdx];
      if (!sheet) {
        this.ensureBgItemPage(pageIdx);
        return;
      }
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(sheet, sx, sy, sw, sh, bx + dx, by + dy, sw / 2, sh / 2);
    },

    drawMobSprite(ctx, mobId, footX, footY, facing = 1, animIdx = 0, scale = 1, opts = {}) {
      let key = String(mobId);
      let info = this.mobsAtlas?.mobs?.[key];
      if (!info || !info.frames?.length) {
        const fb = this.mobFallbackMap[key];
        if (fb) info = this.mobsAtlas?.mobs?.[fb];
      }
      if (!info || !info.frames?.length) {
        ctx.save();
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.beginPath();
        ctx.ellipse(footX, footY, 16, 5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(footX, footY - 22, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        return { w: 32, h: 36, topY: footY - 38 };
      }

      const f = info.frames[animIdx % info.frames.length];
      const [pageIdx, sx, sy, sw, sh, ax, ay] = f;
      const sheet = this.mobPages[pageIdx];
      if (!sheet) {
        this.ensureMobPage(pageIdx);
        return { w: 40, h: 40, topY: footY - 40 };
      }

      const sc = info.sc || 2;
      const dw = (sw / sc) * scale;
      const dh = (sh / sc) * scale;
      const ox = (ax / sc) * scale;
      const oy = (ay / sc) * scale;

      ctx.save();
      ctx.translate(footX, footY);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
      ctx.beginPath();
      ctx.ellipse(0, 1, Math.max(12, dw * 0.4), 4.5 * scale, 0, 0, Math.PI * 2);
      ctx.fill();

      if (opts.wobble) {
        ctx.rotate(opts.wobble);
      }
      ctx.scale(-facing, 1); // NRO mob sprites face left by default
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(sheet, sx, sy, sw, sh, -ox, -oy, dw, dh);
      ctx.restore();
      return { w: dw, h: dh, topY: footY - oy };
    },
  };

  NRO.Assets = Assets;
})();
