(() => {
  'use strict';

  const NRO = (window.NRO = window.NRO || {});

  const World = {
    canvas: null,
    ctx: null,
    map: null,
    mapTile: null,
    terrain: null,
    zoom: 1.75,
    camX: 0,
    camY: 0,
    keys: new Set(),
    mobs: [],
    npcs: [],
    waypoints: [],
    bgItemsBack: [],
    bgItemsFront: [],
    drops: [],
    activeBosses: [],
    projectiles: [],
    effects: [],
    floatTexts: [],
    arenaBoss: null,
    lastTick: 0,
    lastSave: 0,
    lastBossSpawn: 0,
    lastChargeTick: 0,
    lastAttackAt: 0,
    lastHurtAt: 0,
    speechText: '',
    speechUntil: 0,
    shenronUntil: 0,
    blindUntil: 0,
    targetUid: null,

    init(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.resize();
      window.addEventListener('resize', () => this.resize());

      // Seed initial 5 global bosses across the world
      for (let i = 0; i < 5; i++) this.spawnRandomGlobalBoss(true);

      const p = NRO.State.player;
      this.loadMap(p.mapId, p.x, p.y);
      this.lastTick = performance.now();
    },

    resize() {
      if (!this.canvas) return;
      this.canvas.width = window.innerWidth;
      this.canvas.height = window.innerHeight;
      this.computeZoom();
    },

    computeZoom() {
      const W = this.canvas?.width || window.innerWidth || 1280;
      const H = this.canvas?.height || window.innerHeight || 720;
      const mapW = this.terrain?.w || 1248;
      const mapH = this.terrain?.h || 576;

      if (mapW < 960) {
        // Compact indoor maps (e.g. Nhà Gôhan 768x480): fit nicely inside viewport
        this.zoom = Math.min(2.15, Math.max(1.35, Math.min((W * 0.92) / mapW, (H * 0.92) / mapH)));
      } else {
        const baseZoom = W < 700 ? 1.25 : 1.75;
        const minZoomX = W / mapW;
        const minZoomY = H / mapH;
        this.zoom = Math.min(2.35, Math.max(baseZoom, minZoomX, minZoomY));
      }
    },

    snapCamera() {
      const p = NRO.State.player;
      if (!p || !this.canvas) return;
      this.computeZoom();
      const viewW = this.canvas.width / this.zoom;
      const viewH = this.canvas.height / this.zoom;
      const mapW = this.terrain?.w || 1248;
      const mapH = this.terrain?.h || 576;
      this.camX = viewW >= mapW
        ? (mapW - viewW) / 2
        : Math.max(0, Math.min(mapW - viewW, p.x - viewW / 2));
      this.camY = viewH >= mapH
        ? (mapH - viewH) / 2
        : Math.max(0, Math.min(mapH - viewH, p.y - viewH * 0.62));
    },

    getGroundY(x, fallbackY = 432) {
      const t = this.terrain;
      if (!t || !t.groundY || !t.groundY.length) return fallbackY;
      const col = Math.max(0, Math.min(t.groundY.length - 1, Math.floor(x / 24)));
      return t.groundY[col] ?? fallbackY;
    },

    loadMap(mapId, spawnX = null, spawnY = null) {
      const mp = NRO.Assets.mapsById.get(Number(mapId)) || NRO.Assets.mapsById.get(0);
      this.map = mp;
      this.mapTile = NRO.Assets.mapsTiles?.maps?.[String(mp.id)] || {
        w: 1248,
        h: 576,
        tmw: 52,
        tmh: 24,
        tileId: mp.tileId || 1,
        bgId: mp.bgId ?? 0,
        bgType: mp.bgType ?? 0,
        rle: [],
        groundY: [],
        platforms: [],
        bgItems: [],
      };
      this.terrain = this.mapTile;
      NRO.Assets.ensureMapAssets(mp.id);

      const p = NRO.State.player;
      p.mapId = mp.id;
      const midX = Math.round(this.terrain.w / 2);
      p.x = spawnX != null ? Math.max(48, Math.min(this.terrain.w - 48, spawnX)) : midX;
      p.y = spawnY != null ? spawnY : this.getGroundY(p.x, 432);
      p.vx = 0;
      p.vy = 0;

      if (p.pet?.has) {
        p.pet.x = p.x - 42;
        p.pet.y = p.y;
        p.pet.vx = 0;
      }

      // Background items split into behind-actors (layer <= 2) and foreground (layer >= 3)
      const bgTpls = NRO.Assets.mapsTiles?.bgTemplates || [];
      this.bgItemsBack = [];
      this.bgItemsFront = [];
      for (const item of this.mapTile.bgItems || []) {
        const [bid, bx, by] = item;
        const tpl = bgTpls[bid];
        if (!tpl) continue;
        const layer = tpl[1] ?? 1;
        const rec = { bid, x: bx, y: by, layer };
        if (layer >= 3) this.bgItemsFront.push(rec);
        else this.bgItemsBack.push(rec);
      }
      this.bgItemsBack.sort((a, b) => a.layer - b.layer);
      this.bgItemsFront.sort((a, b) => a.layer - b.layer);

      // Waypoints
      this.waypoints = (mp.waypoints || []).map((w) => ({
        name: w[0] || 'Cổng',
        x1: Number(w[1]) || 0,
        y1: Number(w[2]) || 0,
        x2: Number(w[3]) || 0,
        y2: Number(w[4]) || 0,
        goMap: Number(w[7]) || 0,
        goX: Number(w[8]) || 120,
        goY: Number(w[9]) || 384,
      }));

      // NPCs (filter unnamed blank placeholders)
      this.npcs = (mp.npcs || [])
        .map((n) => {
          const nid = Number(n[0]);
          const tpl = NRO.Assets.npcsById.get(nid);
          if (!tpl || (!tpl.name && tpl.head < 0)) return null;
          const nx = Number(n[1]) || 240;
          const ny = Number(n[2]) || this.getGroundY(nx);
          return { id: nid, tpl, x: nx, y: ny };
        })
        .filter(Boolean);

      // Mobs
      this.mobs = (mp.mobs || []).map((m, idx) => {
        const mid = Number(m[0]);
        const tpl = NRO.Assets.mobsById.get(mid) || { id: mid, name: `Quái #${mid}`, hp: 200, speed: 2, percentDame: 5, percentTiemNang: 50 };
        const maxHp = Math.max(20, Number(m[2]) || tpl.hp || 100);
        const mx = Number(m[3]) || 400 + idx * 80;
        const my = Number(m[4]) || this.getGroundY(mx);
        return {
          uid: `mob_${mp.id}_${idx}`,
          id: mid,
          tpl,
          level: Number(m[1]) || 1,
          homeX: mx,
          homeY: my,
          x: mx,
          y: my,
          vx: 0,
          facing: idx % 2 === 0 ? 1 : -1,
          hp: maxHp,
          maxHp,
          alive: true,
          respawnAt: 0,
          lastAtk: 0,
          stunUntil: 0,
          hitUntil: 0,
          animSeed: idx * 3,
        };
      });

      this.drops = [];
      this.projectiles = [];
      this.effects = [];
      this.arenaBoss = null;
      this.targetUid = null;

      this.snapCamera();
      NRO.Systems?.onEnterMap(mp.id);
      NRO.UI?.refreshHud();
      NRO.UI?.toast(`Đã tới ${mp.name} [${mp.id}]`);
    },

    spawnRandomGlobalBoss(silent = false) {
      const bosses = NRO.Assets.bosses;
      if (!bosses || !bosses.length) return null;
      if (this.activeBosses.length >= 8) this.activeBosses.shift();
      const b = bosses[Math.floor(Math.random() * bosses.length)];
      const maps = b.mapJoin && b.mapJoin.length ? b.mapJoin : [5];
      const mapId = maps[Math.floor(Math.random() * maps.length)];
      return this.spawnBossOnMap(b, mapId, null, null, silent);
    },

    spawnBossOnMap(bossData, mapId, x = null, y = null, silent = false) {
      const mp = NRO.Assets.mapsById.get(mapId) || NRO.Assets.mapsById.get(0);
      const ter = NRO.Assets.terrain[String(mp.id)] || { w: 1248, h: 576, groundY: [] };
      const bx = x ?? Math.round(ter.w * (0.35 + Math.random() * 0.3));
      const col = Math.max(0, Math.min((ter.groundY?.length || 1) - 1, Math.floor(bx / 24)));
      const by = y ?? (ter.groundY?.[col] || 400);
      const hpArr = bossData.hp && bossData.hp.length ? bossData.hp : [1000000];
      const maxHp = hpArr[0];
      const inst = {
        uid: `boss_${bossData.key}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        bossData,
        mapId: mp.id,
        mapName: mp.name,
        x: bx,
        y: by,
        vx: 0,
        facing: -1,
        phase: 0,
        hp: maxHp,
        maxHp,
        dame: Math.max(50, bossData.dame || 5000),
        lastAtk: 0,
        lastSay: performance.now(),
        speech: this.cleanSpeech((bossData.textS && bossData.textS[0]) || `${bossData.name} đã tới đây!`),
        speechUntil: performance.now() + 4500,
        stunUntil: 0,
      };
      this.activeBosses.push(inst);
      if (!silent) {
        NRO.UI?.toast(`BOSS ${bossData.name} vừa xuất hiện tại ${mp.name} [${mp.id}]!`);
        NRO.UI?.updateBossTicker();
      }
      return inst;
    },

    getVisibleBosses() {
      const list = this.activeBosses.filter((b) => b.mapId === this.map?.id);
      if (this.arenaBoss && this.arenaBoss.mapId === this.map?.id) list.push(this.arenaBoss);
      return list;
    },

    step(now) {
      const dt = Math.min(0.05, (now - this.lastTick) / 1000);
      this.lastTick = now;
      const p = NRO.State.player;
      if (!p || !this.map) return;

      // Auto-spawn a global boss every 45s
      if (now - this.lastBossSpawn > 45000) {
        this.lastBossSpawn = now;
        this.spawnRandomGlobalBoss(false);
      }

      // Auto-harvest bean tree passive timer
      const beanCap = 5 + (p.beanLevel - 1) * 2;
      const beanInterval = Math.max(12000, 32000 - p.beanLevel * 2000);
      if (Date.now() - p.lastBeanHarvest >= beanInterval && p.beans < beanCap) {
        p.beans = Math.min(beanCap, p.beans + 1);
        p.lastBeanHarvest = Date.now();
        NRO.UI?.refreshHud();
      }

      // Charging KI (Q)
      if (p.charging) {
        if (now - this.lastChargeTick > 220) {
          this.lastChargeTick = now;
          p.hp = Math.min(p.maxHp, p.hp + Math.max(10, Math.round(p.maxHp * 0.06)));
          p.mp = Math.min(p.maxMp, p.mp + Math.max(10, Math.round(p.maxMp * 0.08)));
          this.effects.push({ type: 'charge', x: p.x, y: p.y - 24, r: 28, until: now + 260, color: '#38bdf8' });
          NRO.UI?.refreshHud();
        }
      }

      // Movement
      const speed = 265;
      let moveX = 0;
      if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) moveX -= 1;
      if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) moveX += 1;

      if (moveX !== 0) {
        p.charging = false;
        p.facing = moveX;
      }
      p.vx = moveX * speed;
      p.x = Math.max(26, Math.min(this.terrain.w - 26, p.x + p.vx * dt));

      const flyingUp = this.keys.has('ArrowUp') || this.keys.has('KeyW');
      const downKey = this.keys.has('ArrowDown') || this.keys.has('KeyS');

      if (flyingUp) {
        p.charging = false;
        p.flying = true;
        p.vy = -250;
      } else if (p.flying) {
        p.vy = downKey ? 260 : 120;
      } else {
        p.vy += 980 * dt;
      }

      const prevY = p.y;
      p.y += p.vy * dt;

      // Ground & Platform collisions
      let floorY = this.getGroundY(p.x, 432);
      if (!downKey && p.vy >= 0 && this.terrain.platforms) {
        for (const [px, py, pw] of this.terrain.platforms) {
          if (p.x >= px && p.x <= px + pw && prevY <= py + 6 && p.y >= py) {
            floorY = Math.min(floorY, py);
          }
        }
      }

      if (p.y >= floorY) {
        p.y = floorY;
        p.vy = 0;
        p.flying = false;
      }
      if (p.y < 42) {
        p.y = 42;
        p.vy = 0;
      }

      // Check Waypoints on walk-in at edges
      for (const wp of this.waypoints) {
        const cx = (wp.x1 + wp.x2) / 2;
        const cy = (wp.y1 + wp.y2) / 2;
        if (Math.abs(p.x - cx) < 22 && Math.abs(p.y - cy) < 38) {
          if (moveX !== 0 && (wp.x1 <= 30 || wp.x2 >= this.terrain.w - 30)) {
            this.loadMap(wp.goMap, wp.goX, wp.goY);
            return;
          }
        }
      }

      // Auto-pickup drops near player
      for (let i = this.drops.length - 1; i >= 0; i--) {
        const dr = this.drops[i];
        if (Math.hypot(dr.x - p.x, dr.y - p.y) < 42) {
          this.collectDrop(i);
        } else if (now - dr.spawnAt > 45000) {
          this.drops.splice(i, 1);
        }
      }

      // Update Mobs
      for (const m of this.mobs) {
        if (!m.alive) {
          if (now >= m.respawnAt) {
            m.alive = true;
            m.hp = m.maxHp;
            m.x = m.homeX;
            m.y = m.homeY;
          }
          continue;
        }
        if (now < m.stunUntil) continue;
        const dist = Math.hypot(p.x - m.x, p.y - m.y);
        if (dist < 220 && m.tpl.rangeMove > 0) {
          const dir = p.x >= m.x ? 1 : -1;
          m.facing = dir;
          if (dist > 36) {
            m.vx = dir * (45 + (m.tpl.speed || 2) * 14);
            m.x = Math.max(32, Math.min(this.terrain.w - 32, m.x + m.vx * dt));
            m.y = this.getGroundY(m.x, m.homeY);
          } else {
            m.vx = 0;
            if (now - m.lastAtk > 1500) {
              m.lastAtk = now;
              const rawD = Math.max(1, Math.round((m.maxHp * (m.tpl.percentDame || 5)) / 400));
              this.damagePlayer(rawD, m.tpl.name);
            }
          }
        } else if (m.tpl.rangeMove > 0) {
          m.vx = m.facing * 26;
          m.x += m.vx * dt;
          if (Math.abs(m.x - m.homeX) > 95) m.facing *= -1;
          m.y = this.getGroundY(m.x, m.homeY);
        } else {
          m.vx = 0;
        }
      }

      // Update Bosses on current map
      const mapBosses = this.getVisibleBosses();
      for (const b of mapBosses) {
        if (now < b.stunUntil) {
          b.vx = 0;
          continue;
        }
        const dist = Math.hypot(p.x - b.x, p.y - b.y);
        b.facing = p.x >= b.x ? 1 : -1;
        if (dist > 54 && dist < 520) {
          b.vx = b.facing * 95;
          b.x = Math.max(36, Math.min(this.terrain.w - 36, b.x + b.vx * dt));
          b.y = this.getGroundY(b.x, b.y);
        } else {
          b.vx = 0;
        }
        if (dist <= 95 && now - b.lastAtk > 1800) {
          b.lastAtk = now;
          const bossDmg = Math.max(20, Math.round(b.dame * 0.25));
          this.damagePlayer(bossDmg, b.bossData.name);
          this.effects.push({ type: 'hit', x: p.x, y: p.y - 26, r: 22, until: now + 220, color: '#ef4444' });
        }
        if (now - b.lastSay > 9000) {
          b.lastSay = now;
          const lines = b.bossData.textM?.length ? b.bossData.textM : ['Ngươi chỉ có thế thôi sao?', 'Hãy nếm thử sức mạnh thật sự!'];
          b.speech = this.cleanSpeech(lines[Math.floor(Math.random() * lines.length)]);
          b.speechUntil = now + 3800;
        }
      }

      // Update Pet AI
      if (p.pet?.has && !p.pet.fused && p.pet.status !== 'home') {
        const pet = p.pet;
        let targetEnemy = null;
        if (pet.status === 'attack' || pet.status === 'protect') {
          let bestD = pet.status === 'protect' ? 220 : 380;
          for (const m of this.mobs) {
            if (!m.alive) continue;
            const d = Math.hypot(m.x - p.x, m.y - p.y);
            if (d < bestD) { bestD = d; targetEnemy = m; }
          }
          for (const b of mapBosses) {
            const d = Math.hypot(b.x - p.x, b.y - p.y);
            if (d < bestD) { bestD = d; targetEnemy = b; }
          }
        }
        if (targetEnemy) {
          const dx = targetEnemy.x - pet.x;
          pet.facing = dx >= 0 ? 1 : -1;
          if (Math.abs(dx) > 42) {
            pet.vx = pet.facing * 200;
            pet.x += pet.vx * dt;
            pet.y = this.getGroundY(pet.x, p.y);
          } else {
            pet.vx = 0;
            if (!pet.lastAtk || now - pet.lastAtk > 1100) {
              pet.lastAtk = now;
              this.applyDamageToTarget(targetEnemy, pet.dame, false, '#a3e635');
            }
          }
        } else {
          const goalX = p.x - p.facing * 42;
          const dx = goalX - pet.x;
          if (Math.abs(dx) > 10) {
            pet.facing = dx >= 0 ? 1 : -1;
            pet.vx = pet.facing * 230;
            pet.x += pet.facing * Math.min(230 * dt, Math.abs(dx));
          } else {
            pet.vx = 0;
          }
          pet.y += (p.y - pet.y) * Math.min(1, dt * 8);
        }
      }

      // Update Projectiles
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const pr = this.projectiles[i];
        pr.x += pr.vx * dt;
        pr.y += pr.vy * dt;
        pr.life -= dt;
        let hit = false;
        const targets = [...this.mobs.filter((m) => m.alive), ...mapBosses];
        for (const t of targets) {
          if (Math.hypot(t.x - pr.x, (t.y - 26) - pr.y) < (pr.radius || 30)) {
            this.applyDamageToTarget(t, pr.damage, pr.isCrit, pr.color);
            this.effects.push({ type: 'hit', x: pr.x, y: pr.y, r: pr.boom || 34, until: now + 260, color: pr.color });
            hit = true;
            if (!pr.pierce) break;
          }
        }
        if (hit && !pr.pierce) {
          this.projectiles.splice(i, 1);
        } else if (pr.life <= 0 || pr.x < 0 || pr.x > this.terrain.w) {
          this.projectiles.splice(i, 1);
        }
      }

      this.effects = this.effects.filter((e) => e.until > now);
      this.floatTexts = this.floatTexts.filter((ft) => ft.until > now);

      // Zoomed camera smooth follow
      this.computeZoom();
      const viewW = this.canvas.width / this.zoom;
      const viewH = this.canvas.height / this.zoom;
      const mapW = this.terrain.w || 1248;
      const mapH = this.terrain.h || 576;
      const targetCamX = viewW >= mapW
        ? (mapW - viewW) / 2
        : Math.max(0, Math.min(mapW - viewW, p.x - viewW / 2));
      const targetCamY = viewH >= mapH
        ? (mapH - viewH) / 2
        : Math.max(0, Math.min(mapH - viewH, p.y - viewH * 0.62));
      this.camX += (targetCamX - this.camX) * Math.min(1, dt * 10);
      this.camY += (targetCamY - this.camY) * Math.min(1, dt * 10);

      // Autosave every 15s
      if (now - this.lastSave > 15000) {
        this.lastSave = now;
        NRO.State.save();
      }
    },

    damagePlayer(amount, sourceName) {
      const p = NRO.State.player;
      if (p.godMode || Date.now() < p.shieldUntil) {
        this.spawnFloatText(p.x, p.y - 54, 'MIỄN ST', '#38bdf8');
        return;
      }
      this.lastHurtAt = performance.now();
      const reduced = Math.max(1, amount - Math.floor(p.def * 0.5));
      p.hp = Math.max(0, p.hp - reduced);
      this.spawnFloatText(p.x, p.y - 54, `-${NRO.State.fmtNum(reduced)}`, '#f87171');
      if (p.hp <= 0) {
        const homeMap = NRO.State.PLANET_STARTERS[p.planet]?.mapId ?? 0;
        p.hp = p.maxHp;
        p.mp = p.maxMp;
        p.shieldUntil = Math.max(p.shieldUntil || 0, Date.now() + 3000);
        NRO.UI?.toast(`Bạn đã gục trước ${sourceName} và được hồi sinh về làng!`);
        this.loadMap(homeMap, 360, 432);
      }
      NRO.UI?.refreshHud();
    },

    findNearestEnemy(maxRange = 420) {
      const p = NRO.State.player;
      const candidates = [...this.mobs.filter((m) => m.alive), ...this.getVisibleBosses()];
      if (this.targetUid) {
        const lock = candidates.find((c) => c.uid === this.targetUid);
        if (lock && Math.hypot(lock.x - p.x, lock.y - p.y) <= maxRange + 80) return lock;
      }
      let best = null;
      let bestD = maxRange;
      for (const c of candidates) {
        const d = Math.hypot(c.x - p.x, c.y - p.y);
        if (d < bestD) {
          bestD = d;
          best = c;
        }
      }
      if (best) this.targetUid = best.uid;
      return best;
    },

    castSkill(skillId = null) {
      const p = NRO.State.player;
      const now = performance.now();
      const sid = skillId != null ? skillId : p.selectedSkillId;
      const learned = p.skills.find((s) => s.id === sid);
      const clsSkills = NRO.Assets.data.skills[String(p.planet)] || [];
      const tpl = clsSkills.find((s) => s.id === sid) || clsSkills[0];
      if (!tpl) return;

      const point = learned?.point || 1;
      const lvObj = tpl.levels[Math.min(tpl.levels.length - 1, Math.max(0, point - 1))] || {};
      const cd = Math.max(250, Number(lvObj.cool_down) || 500);
      if (learned && now - (learned.lastCast || 0) < cd) return;

      let manaNeed = Number(lvObj.mana_use) || 0;
      if (tpl.manaUseType === 1) manaNeed = Math.round((p.maxMp * manaNeed) / 100);
      if (!p.godMode && p.mp < manaNeed) {
        NRO.UI?.toast('Không đủ KI! Bấm Q để tụ KI hoặc ăn Đậu Thần.');
        return;
      }
      if (!p.godMode) p.mp = Math.max(0, p.mp - manaNeed);
      if (learned) learned.lastCast = now;
      p.charging = false;
      this.lastAttackAt = now;

      const pct = Number(lvObj.damage) || 100;
      const isCrit = Math.random() * 100 < p.crit;
      const baseDmg = Math.round((p.dame * pct) / 100 * (isCrit ? 2 : 1) * (0.94 + Math.random() * 0.12));

      if (sid === 7 || sid === 8) {
        const healHp = Math.round((p.maxHp * Math.min(100, pct)) / 100);
        p.hp = Math.min(p.maxHp, p.hp + healHp);
        p.mp = Math.min(p.maxMp, p.mp + Math.round(p.maxMp * 0.4));
        this.effects.push({ type: 'charge', x: p.x, y: p.y - 24, r: 42, until: now + 450, color: '#4ade80' });
        this.spawnFloatText(p.x, p.y - 54, `+${NRO.State.fmtNum(healHp)} HP`, '#4ade80');
        NRO.UI?.refreshHud();
        return;
      }
      if (sid === 13) {
        p.transformedUntil = Date.now() + 60000;
        NRO.State.recomputeStats();
        p.hp = p.maxHp;
        this.effects.push({ type: 'boom', x: p.x, y: p.y - 24, r: 90, until: now + 600, color: '#facc15' });
        NRO.UI?.toast('Biến hình thành công! HP, KI +100% và Sức đánh +80% trong 60 giây.');
        NRO.UI?.refreshHud();
        return;
      }
      if (sid === 19) {
        p.shieldUntil = Date.now() + 15000;
        this.effects.push({ type: 'charge', x: p.x, y: p.y - 24, r: 48, until: now + 500, color: '#38bdf8' });
        NRO.UI?.toast('Đã bật Khiên năng lượng (miễn nhiễm sát thương 15 giây)!');
        return;
      }
      if (sid === 12) {
        if (!p.pet.has) {
          p.pet.has = true;
          p.pet.x = p.x - 40;
          p.pet.y = p.y;
        }
        p.pet.hp = p.pet.maxHp;
        NRO.UI?.toast('Đệ tử đã được hồi sinh & tăng cường sinh lực!');
        return;
      }
      if (sid === 6 || sid === 22 || sid === 23) {
        this.blindUntil = now + 350;
        const targets = [...this.mobs.filter((m) => m.alive), ...this.getVisibleBosses()];
        let hits = 0;
        for (const t of targets) {
          if (Math.hypot(t.x - p.x, t.y - p.y) < 320) {
            t.stunUntil = now + 4500;
            this.spawnFloatText(t.x, t.y - 50, 'CHOÁNG!', '#fef08a');
            hits++;
          }
        }
        this.effects.push({ type: 'boom', x: p.x, y: p.y - 26, r: 160, until: now + 420, color: '#fef08a' });
        if (!hits) NRO.UI?.toast(`Đã thi triển ${tpl.name}!`);
        return;
      }

      const target = this.findNearestEnemy(480);
      if (target) p.facing = target.x >= p.x ? 1 : -1;

      if (sid === 10 || sid === 14 || sid === 21) {
        const cx = target ? target.x : p.x + p.facing * 120;
        const cy = target ? target.y - 24 : p.y - 24;
        this.effects.push({ type: 'boom', x: cx, y: cy, r: 150, until: now + 520, color: sid === 14 ? '#f97316' : '#38bdf8' });
        const targets = [...this.mobs.filter((m) => m.alive), ...this.getVisibleBosses()];
        for (const t of targets) {
          if (Math.hypot(t.x - cx, (t.y - 24) - cy) < 175) {
            this.applyDamageToTarget(t, baseDmg, isCrit, '#38bdf8');
          }
        }
      } else if ([1, 3, 5, 11, 17].includes(sid)) {
        const colors = { 1: '#38bdf8', 3: '#fbbf24', 5: '#f97316', 11: '#c084fc', 17: '#f43f5e' };
        const angle = target ? Math.atan2((target.y - 24) - (p.y - 28), target.x - p.x) : (p.facing > 0 ? 0 : Math.PI);
        const spd = 680;
        const count = sid === 17 ? 3 : 1;
        for (let k = 0; k < count; k++) {
          const a = angle + (k - (count - 1) / 2) * 0.08;
          this.projectiles.push({
            x: p.x + Math.cos(a) * 18,
            y: p.y - 28 + Math.sin(a) * 18,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            damage: Math.round(baseDmg / count),
            isCrit,
            color: colors[sid] || '#38bdf8',
            life: 0.9,
            radius: 36,
            boom: 44,
          });
        }
      } else {
        if (sid === 20 && target) {
          p.x = target.x - p.facing * 32;
          p.y = target.y;
        }
        const hitX = p.x + p.facing * 34;
        this.effects.push({ type: 'hit', x: hitX, y: p.y - 26, r: 34, until: now + 200, color: '#fbbf24' });
        const targets = [...this.mobs.filter((m) => m.alive), ...this.getVisibleBosses()];
        let struck = false;
        for (const t of targets) {
          if (Math.hypot(t.x - p.x, t.y - p.y) < 105) {
            this.applyDamageToTarget(t, baseDmg, isCrit, '#fbbf24');
            struck = true;
            break;
          }
        }
        if (!struck && target && Math.hypot(target.x - p.x, target.y - p.y) < 220) {
          p.x += (target.x - p.x) * 0.45;
        }
      }

      NRO.UI?.refreshHud();
    },

    applyDamageToTarget(t, dmg, isCrit, color) {
      const p = NRO.State.player;
      t.hp = Math.max(0, t.hp - dmg);
      t.hitUntil = performance.now() + 280;
      this.spawnFloatText(
        t.x + (Math.random() - 0.5) * 16,
        t.y - 52,
        (isCrit ? 'CM! ' : '') + NRO.State.fmtNum(dmg),
        isCrit ? '#fde047' : (color || '#fff')
      );

      if (p.absorbHp > 0) p.hp = Math.min(p.maxHp, p.hp + Math.round((dmg * p.absorbHp) / 100));
      if (p.absorbMp > 0) p.mp = Math.min(p.maxMp, p.mp + Math.round((dmg * p.absorbMp) / 100));
      NRO.State.gainPowerAndTN(Math.max(5, Math.round(Math.min(dmg, t.maxHp) * 0.15)));

      if (t.hp <= 0) {
        if (t.bossData) {
          this.onBossDefeated(t);
        } else {
          this.onMobDefeated(t);
        }
      }
      NRO.UI?.refreshHud();
    },

    onMobDefeated(m) {
      m.alive = false;
      m.respawnAt = performance.now() + 5000;
      if (this.targetUid === m.uid) this.targetUid = null;

      NRO.State.gainPowerAndTN(Math.max(15, Math.round((m.maxHp * (m.tpl.percentTiemNang || 50)) / 100)));

      const goldAmt = Math.max(50, Math.round(m.maxHp * 0.8 + Math.random() * 150));
      this.drops.push({ type: 'gold', amount: goldAmt, iconId: 933, x: m.x - 10, y: m.y, spawnAt: performance.now() });

      const r = Math.random();
      if (r < 0.08) {
        const dbId = 14 + Math.floor(Math.random() * 7);
        this.drops.push({ type: 'item', tempId: dbId, qty: 1, iconId: NRO.Assets.itemsById.get(dbId)?.iconId || 425, x: m.x + 12, y: m.y, spawnAt: performance.now() });
      } else if (r < 0.18) {
        const stoneId = 220 + Math.floor(Math.random() * 5);
        this.drops.push({ type: 'item', tempId: stoneId, qty: 1, iconId: NRO.Assets.itemsById.get(stoneId)?.iconId || 1085, x: m.x + 12, y: m.y, spawnAt: performance.now() });
      } else if (r < 0.25) {
        const splId = 441 + Math.floor(Math.random() * 7);
        this.drops.push({ type: 'item', tempId: splId, qty: 1, iconId: NRO.Assets.itemsById.get(splId)?.iconId || 1416, x: m.x + 12, y: m.y, spawnAt: performance.now() });
      }

      NRO.Systems?.onMobKilled(m.id, m.tpl.name);
    },

    onBossDefeated(b) {
      const p = NRO.State.player;
      const hpArr = b.bossData.hp || [b.maxHp];
      if (b.phase + 1 < hpArr.length) {
        b.phase++;
        b.maxHp = hpArr[b.phase];
        b.hp = b.maxHp;
        b.speech = this.cleanSpeech((b.bossData.textM && b.bossData.textM[0]) || 'Ngươi ép ta phải tung hết sức mạnh!');
        b.speechUntil = performance.now() + 4000;
        NRO.UI?.toast(`${b.bossData.name} đã chuyển sang dạng ${b.phase + 1}!`);
        return;
      }

      if (b === this.arenaBoss) {
        this.arenaBoss = null;
        p.pvpPoints += 10;
        p.gem += 50;
        p.ruby += 25;
        NRO.State.addItemToBag(457, 3);
        NRO.UI?.toast(`Chiến thắng Võ đài trước ${b.bossData.name}! Nhận +50 Ngọc, +25 Hồng ngọc, +3 Thỏi vàng.`);
        return;
      }

      const idx = this.activeBosses.findIndex((x) => x.uid === b.uid);
      if (idx !== -1) this.activeBosses.splice(idx, 1);

      p.bossKills += 1;
      NRO.State.gainPowerAndTN(500000);
      NRO.UI?.toast(`Đã hạ gục BOSS ${b.bossData.name}! Rơi nhiều vật phẩm quý!`);
      NRO.UI?.updateBossTicker();

      const dropsList = [
        { type: 'item', tempId: 457, qty: 5 },
        { type: 'item', tempId: 14 + Math.floor(Math.random() * 4), qty: 1 },
        { type: 'item', tempId: 454, qty: 1 },
        { type: 'item', tempId: 555 + Math.floor(Math.random() * 12), qty: 1 },
      ];
      dropsList.forEach((d, k) => {
        const it = NRO.Assets.itemsById.get(d.tempId);
        if (it) {
          this.drops.push({
            type: 'item',
            tempId: d.tempId,
            qty: d.qty,
            iconId: it.iconId,
            x: b.x + (k - 1.5) * 26,
            y: b.y,
            spawnAt: performance.now(),
          });
        }
      });

      NRO.Systems?.onBossKilled(b.bossData.name);
    },

    collectDrop(idx) {
      const dr = this.drops[idx];
      if (!dr) return;
      const p = NRO.State.player;
      if (dr.type === 'gold') {
        p.gold += dr.amount;
        this.spawnFloatText(p.x, p.y - 46, `+${NRO.State.fmtNum(dr.amount)} Vàng`, '#fde047');
        this.drops.splice(idx, 1);
      } else if (dr.type === 'item') {
        if (NRO.State.addItemToBag(dr.tempId, dr.qty)) {
          const it = NRO.Assets.itemsById.get(dr.tempId);
          this.spawnFloatText(p.x, p.y - 46, `+${dr.qty} ${it?.name || 'Vật phẩm'}`, '#86efac');
          this.drops.splice(idx, 1);
        } else {
          NRO.UI?.toast('Hành trang đã đầy (60/60)! Hãy cất vào Rương hoặc bán bớt.');
        }
      }
      NRO.UI?.refreshHud();
    },

    interactNearest() {
      const p = NRO.State.player;
      for (let i = this.drops.length - 1; i >= 0; i--) {
        if (Math.hypot(this.drops[i].x - p.x, this.drops[i].y - p.y) < 75) {
          this.collectDrop(i);
          return;
        }
      }
      let bestNpc = null;
      let bestND = 95;
      for (const n of this.npcs) {
        const d = Math.hypot(n.x - p.x, n.y - p.y);
        if (d < bestND) {
          bestND = d;
          bestNpc = n;
        }
      }
      if (bestNpc) {
        NRO.Systems.openNpcMenu(bestNpc.id);
        return;
      }
      let bestWp = null;
      let bestWD = 85;
      for (const wp of this.waypoints) {
        const cx = (wp.x1 + wp.x2) / 2;
        const cy = (wp.y1 + wp.y2) / 2;
        const d = Math.hypot(cx - p.x, cy - p.y);
        if (d < bestWD) {
          bestWD = d;
          bestWp = wp;
        }
      }
      if (bestWp) {
        this.loadMap(bestWp.goMap, bestWp.goX, bestWp.goY);
        return;
      }
      NRO.UI?.toast('Không có NPC, vật phẩm hay cổng nào gần bạn.');
    },

    spawnFloatText(x, y, text, color = '#fff') {
      this.floatTexts.push({ x, y, text, color, until: performance.now() + 900 });
    },

    getActorPose(entity, now, isPlayer = false) {
      if (isPlayer) {
        if (now - this.lastHurtAt < 220) return 'hurt';
        if (now - this.lastAttackAt < 240) {
          return Math.floor(this.lastAttackAt) % 2 === 0 ? 'attack1' : 'attack2';
        }
      }
      if (entity.charging) return 'charge';
      const floorY = this.getGroundY(entity.x, entity.y);
      const inAir = entity.y < floorY - 4;
      if (inAir) {
        if (Math.abs(entity.vx || 0) > 25 && (entity.vy || 0) <= 130) return 'fly';
        return (entity.vy || 0) < 0 ? 'jump' : 'fall';
      }
      if (Math.abs(entity.vx || 0) > 12) {
        const wf = Math.floor(now / 110) % 4;
        return `walk${wf}`;
      }
      return Math.floor(now / 420) % 2 === 0 ? 'stand0' : 'stand1';
    },

    render() {
      const ctx = this.ctx;
      if (!ctx || !this.map || !this.mapTile) return;
      const W = this.canvas.width;
      const H = this.canvas.height;
      const now = performance.now();

      this.computeZoom();
      const viewW = W / this.zoom;
      const viewH = H / this.zoom;

      // Ground horizon screen position for parallax sky alignment
      const sampleX = Math.round(this.camX + viewW * 0.5);
      const sampleGroundY = this.getGroundY(sampleX, 432);
      const groundScreenY = (sampleGroundY - this.camY) * this.zoom;

      // 1. Real HD parallax sky layers, sun, clouds & Shenron
      NRO.Assets.drawSkyBg(
        ctx,
        this.mapTile.bgId ?? this.map.bgId ?? 0,
        this.mapTile.bgType ?? this.map.bgType ?? 0,
        this.map.planet,
        W,
        H,
        this.camX,
        groundScreenY,
        now,
        Date.now() < this.shenronUntil
      );

      ctx.save();
      ctx.scale(this.zoom, this.zoom);
      ctx.translate(-this.camX, -this.camY);

      // Subtle framed border for compact indoor rooms narrower than screen
      if (this.mapTile.w < viewW || this.mapTile.h < viewH) {
        ctx.fillStyle = 'rgba(10, 16, 28, 0.55)';
        ctx.fillRect(this.camX - 40, this.camY - 40, viewW + 80, viewH + 80);
      }

      // 2. Background items layer 0-1 (houses, distant big trees)
      for (const bi of this.bgItemsBack) {
        if (bi.layer <= 1) NRO.Assets.drawBgItem(ctx, bi.bid, bi.x, bi.y);
      }

      // 3. Real HD x2 tilemap grid
      NRO.Assets.drawTileMap(ctx, this.mapTile, this.camX, this.camY, viewW, viewH);

      // 4. Background items layer 2 (mid-ground rocks, fences, bushes behind NPCs)
      for (const bi of this.bgItemsBack) {
        if (bi.layer >= 2) NRO.Assets.drawBgItem(ctx, bi.bid, bi.x, bi.y);
      }

      // 5. Waypoint Portals
      for (const wp of this.waypoints) {
        const cx = (wp.x1 + wp.x2) / 2;
        const cy = (wp.y1 + wp.y2) / 2;
        const pulse = 1 + Math.sin(now * 0.006) * 0.14;
        const grad = ctx.createRadialGradient(cx, cy - 16, 3, cx, cy - 16, 22 * pulse);
        grad.addColorStop(0, 'rgba(56, 189, 248, 0.9)');
        grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(cx, cy - 16, 16 * pulse, 24 * pulse, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.font = 'bold 10px "Be Vietnam Pro", sans-serif';
        ctx.textAlign = 'center';
        const tw = ctx.measureText(wp.name).width + 10;
        const mapW = this.mapTile.w || 1248;
        const boxX = Math.max(4, Math.min(mapW - tw - 4, cx - tw / 2));
        ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
        ctx.fillRect(boxX, cy - 42, tw, 15);
        ctx.fillStyle = '#7dd3fc';
        ctx.fillText(wp.name, boxX + tw / 2, cy - 31);
      }

      // 6. Drops
      for (const dr of this.drops) {
        const bob = Math.sin(now * 0.006 + dr.x) * 2.5;
        NRO.Assets.drawIcon(ctx, dr.iconId, dr.x, dr.y - 12 + bob, 1.0);
      }

      // 7. NPCs (real CharInfo + Special NPCs caycot / egg / watermelon)
      for (const n of this.npcs) {
        let topY;
        if (n.tpl.id === 6 || n.tpl.id === 50 || n.tpl.id === 51) {
          topY = NRO.Assets.drawSpecialNpc(ctx, n.tpl, n.x, n.y, now);
        } else {
          const facing = n.x > NRO.State.player.x ? -1 : 1;
          const pose = Math.floor(now / 480 + n.id) % 2 === 0 ? 'stand0' : 'stand1';
          topY = NRO.Assets.drawCharParts(ctx, n.tpl.head, n.tpl.body, n.tpl.leg, n.x, n.y, facing, pose, { scale: 1 });
        }
        const label = n.tpl.name;
        if (label) {
          ctx.font = 'bold 10px "Be Vietnam Pro", sans-serif';
          ctx.textAlign = 'center';
          const tw = ctx.measureText(label).width + 10;
          const boxY = (topY || n.y - 44) - 21;
          ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
          ctx.fillRect(n.x - tw / 2, boxY, tw, 15);
          ctx.fillStyle = '#fde047';
          ctx.fillText(label, n.x, boxY + 11);
        }
      }

      // 8. Mobs (real animated frames!)
      const mobFrameBase = Math.floor(now / 170);
      for (const m of this.mobs) {
        if (!m.alive) continue;
        const isDummy = m.id === 0;
        const beingHit = now < (m.hitUntil || 0);
        const animIdx = isDummy ? (beingHit ? 1 + (mobFrameBase % 2) : 0) : mobFrameBase + m.animSeed;
        const wobble = isDummy && beingHit ? Math.sin(now * 0.06) * 0.14 : 0;
        const sp = NRO.Assets.drawMobSprite(ctx, m.id, m.x, m.y, m.facing, animIdx, 1, { wobble });
        const topY = (sp?.topY || m.y - 44) - 10;

        const bw = 40;
        ctx.fillStyle = 'rgba(0,0,0,0.68)';
        ctx.fillRect(m.x - bw / 2, topY, bw, 4.5);
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(m.x - bw / 2, topY, bw * Math.max(0, m.hp / m.maxHp), 4.5);

        ctx.font = '600 10px "Be Vietnam Pro", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
        const mw = ctx.measureText(m.tpl.name).width + 8;
        ctx.fillRect(m.x - mw / 2, topY - 14, mw, 12);
        ctx.fillStyle = this.targetUid === m.uid ? '#fde047' : '#ffffff';
        ctx.fillText(m.tpl.name, m.x, topY - 5);
      }

      // 9. Bosses on current map
      for (const b of this.getVisibleBosses()) {
        const outfit = b.bossData.outfit || [0, 1, 2];
        const bPose = Math.abs(b.vx || 0) > 8
          ? `walk${Math.floor(now / 120) % 4}`
          : Math.floor(now / 420) % 2 === 0 ? 'stand0' : 'stand1';
        const topY = NRO.Assets.drawCharParts(ctx, outfit[0], outfit[1], outfit[2], b.x, b.y, b.facing, bPose, {
          scale: 1.15,
          auraColor: 'rgba(239, 68, 68, 0.52)',
        });
        const barY = (topY || b.y - 54) - 12;
        const bw = 68;
        ctx.fillStyle = 'rgba(0,0,0,0.75)';
        ctx.fillRect(b.x - bw / 2, barY, bw, 5.5);
        ctx.fillStyle = '#f97316';
        ctx.fillRect(b.x - bw / 2, barY, bw * Math.max(0, b.hp / b.maxHp), 5.5);

        ctx.font = 'bold 10px "Be Vietnam Pro", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#fca5a5';
        ctx.fillText(`[BOSS] ${b.bossData.name}`, b.x, barY - 4);

        if (b.speech && now < b.speechUntil) {
          this.drawSpeechBubble(ctx, b.x, barY - 18, b.speech);
        }
      }

      // 10. Pet Companion
      const p = NRO.State.player;
      if (p.pet?.has && !p.pet.fused && p.pet.status !== 'home') {
        const pet = p.pet;
        const petPose = this.getActorPose(pet, now, false);
        const petTop = NRO.Assets.drawCharParts(ctx, pet.head, pet.body, pet.leg, pet.x, pet.y, pet.facing, petPose, {
          scale: 0.85,
          auraColor: 'rgba(163, 230, 53, 0.35)',
        });
        ctx.font = '600 9.5px "Be Vietnam Pro", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#bef264';
        ctx.fillText(pet.name, pet.x, (petTop || pet.y - 36) - 6);
      }

      // 11. Player
      const parts = NRO.State.getEquippedParts();
      const auraColor = Date.now() < p.transformedUntil
        ? 'rgba(250, 204, 21, 0.6)'
        : p.charging
        ? 'rgba(56, 189, 248, 0.55)'
        : Date.now() < p.shieldUntil
        ? 'rgba(56, 189, 248, 0.45)'
        : null;
      const pPose = this.getActorPose(p, now, true);
      const pTop = NRO.Assets.drawCharParts(ctx, parts.head, parts.body, parts.leg, p.x, p.y, p.facing, pPose, {
        scale: 1,
        auraColor,
        flagIconId: parts.flagIconId,
      });

      const nameLabelY = (pTop || p.y - 42) - 8;
      ctx.font = 'bold 10.5px "Be Vietnam Pro", sans-serif';
      ctx.textAlign = 'center';
      const pName = p.pet?.fused ? `${p.name} [Hợp Thể]` : p.name;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      const pnw = ctx.measureText(pName).width + 8;
      ctx.fillRect(p.x - pnw / 2, nameLabelY - 11, pnw, 13);
      ctx.fillStyle = '#fef08a';
      ctx.fillText(pName, p.x, nameLabelY - 1);

      if (this.speechText && now < this.speechUntil) {
        this.drawSpeechBubble(ctx, p.x, nameLabelY - 16, this.speechText);
      }

      // 12. Projectiles & Effects & Floating Damage
      for (const pr of this.projectiles) {
        ctx.save();
        ctx.fillStyle = pr.color;
        ctx.shadowColor = pr.color;
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.arc(pr.x, pr.y, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(pr.x, pr.y, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      for (const ef of this.effects) {
        const alpha = Math.max(0, (ef.until - now) / 400);
        ctx.save();
        ctx.globalAlpha = Math.min(1, alpha);
        ctx.strokeStyle = ef.color;
        ctx.lineWidth = ef.type === 'boom' ? 4 : 2.5;
        ctx.beginPath();
        ctx.arc(ef.x, ef.y, ef.r * (1.2 - alpha * 0.4), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      ctx.font = 'bold 12px "Chakra Petch", sans-serif';
      ctx.textAlign = 'center';
      for (const ft of this.floatTexts) {
        const rise = (1 - (ft.until - now) / 900) * 24;
        ctx.fillStyle = 'rgba(0,0,0,0.75)';
        ctx.fillText(ft.text, ft.x + 1, ft.y - rise + 1);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, ft.x, ft.y - rise);
      }

      // 13. Foreground background items (layer >= 3: grass tufts, stones, bushes in front of feet)
      for (const bi of this.bgItemsFront) {
        NRO.Assets.drawBgItem(ctx, bi.bid, bi.x, bi.y);
      }

      ctx.restore();

      // Thái Dương Hạ San screen flash
      if (now < this.blindUntil) {
        ctx.fillStyle = `rgba(254, 249, 195, ${Math.min(0.65, (this.blindUntil - now) / 500)})`;
        ctx.fillRect(0, 0, W, H);
      }
    },

    cleanSpeech(s) {
      return String(s ?? '').replace(/^\|\-?\d+\|/g, '').replace(/\|/g, ' ').trim();
    },

    drawSpeechBubble(ctx, x, y, text) {
      const clean = this.cleanSpeech(text);
      const shown = clean.length > 46 ? clean.slice(0, 45) + '…' : clean;
      ctx.save();
      ctx.font = '600 10px "Be Vietnam Pro", sans-serif';
      const tw = Math.max(54, ctx.measureText(shown).width + 14);
      const bx = x - tw / 2;
      const by = y - 20;
      ctx.fillStyle = 'rgba(255, 253, 245, 0.94)';
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(bx, by, tw, 19, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#1f160d';
      ctx.textAlign = 'center';
      ctx.fillText(shown, x, by + 13);
      ctx.restore();
    },

    handleCanvasClick(clientX, clientY) {
      const rect = this.canvas.getBoundingClientRect();
      const wx = (clientX - rect.left) / this.zoom + this.camX;
      const wy = (clientY - rect.top) / this.zoom + this.camY;

      for (const n of this.npcs) {
        if (Math.abs(wx - n.x) < 34 && wy >= n.y - 76 && wy <= n.y + 10) {
          NRO.Systems.openNpcMenu(n.id);
          return;
        }
      }
      for (const wp of this.waypoints) {
        const cx = (wp.x1 + wp.x2) / 2;
        const cy = (wp.y1 + wp.y2) / 2;
        if (Math.hypot(wx - cx, wy - (cy - 18)) < 36) {
          this.loadMap(wp.goMap, wp.goX, wp.goY);
          return;
        }
      }
      for (const b of this.getVisibleBosses()) {
        if (Math.hypot(wx - b.x, wy - (b.y - 36)) < 48) {
          this.targetUid = b.uid;
          this.castSkill();
          return;
        }
      }
      for (const m of this.mobs) {
        if (m.alive && Math.hypot(wx - m.x, wy - (m.y - 24)) < 44) {
          this.targetUid = m.uid;
          this.castSkill();
          return;
        }
      }
      const p = NRO.State.player;
      p.facing = wx >= p.x ? 1 : -1;
      p.x = Math.max(36, Math.min(this.terrain.w - 36, p.x + Math.max(-140, Math.min(140, wx - p.x))));
      p.y = this.getGroundY(p.x, p.y);
    },
  };

  NRO.World = World;
})();
