(() => {
  'use strict';

  const NRO = (window.NRO = window.NRO || {});
  const SAVE_KEY = 'nro_mad_web_save_v1';

  const PLANET_STARTERS = {
    0: { name: 'Trái Đất', tag: 'TĐ', mapId: 0, head: 64, body: 14, leg: 15, items: [0, 6, 21, 27, 12], heads: [64, 30, 31] },
    1: { name: 'Namếc', tag: 'NM', mapId: 7, head: 9, body: 10, leg: 11, items: [1, 7, 22, 28, 12], heads: [9, 29, 32] },
    2: { name: 'Xayda', tag: 'XD', mapId: 14, head: 6, body: 16, leg: 17, items: [2, 8, 23, 29, 12], heads: [6, 27, 28] },
  };

  const State = {
    player: null,
    PLANET_STARTERS,

    createDefault(name, planet, chosenHead) {
      const p = Number(planet) || 0;
      const st = PLANET_STARTERS[p] || PLANET_STARTERS[0];
      const data = NRO.Assets.data;
      const clsSkills = (data.skills[String(p)] || []).map((sk, idx) => ({
        id: sk.id,
        point: idx < 2 ? 1 : 0,
        lastCast: 0,
      }));

      const equipItem = (tempId, opts) => ({
        uid: this.uid(),
        tempId,
        qty: 1,
        options: opts || this.rollBaseOptions(tempId),
        star: 0,
        maxStar: 0,
        upgrade: 0,
      });

      const itemsBody = {
        0: equipItem(st.items[0], [[47, 5]]),
        1: equipItem(st.items[1], [[6, 50]]),
        2: equipItem(st.items[2], [[0, 12]]),
        3: equipItem(st.items[3], [[7, 40]]),
        4: equipItem(st.items[4], [[14, 1]]),
        5: null, // Cải trang
        6: null, // Giáp tập
        7: null, // Bông tai Porata
        8: null, // Cờ / Linh thú
      };

      const player = {
        name: (name || 'Chiến Binh').trim().slice(0, 14) || 'Chiến Binh',
        planet: p,
        head: chosenHead || st.head,
        mapId: st.mapId,
        zone: 0,
        x: 360,
        y: 432,
        vx: 0,
        vy: 0,
        facing: 1,
        flying: false,
        charging: false,
        transformedUntil: 0,
        shieldUntil: 0,
        power: 2000,
        tiemNang: 2500,
        hpGoc: 200,
        mpGoc: 200,
        dameGoc: 25,
        defGoc: 5,
        critGoc: 3,
        hp: 250,
        mp: 240,
        maxHp: 250,
        maxMp: 240,
        dame: 37,
        def: 10,
        crit: 4,
        absorbHp: 0,
        absorbMp: 0,
        tnBoostPct: 0,
        gold: 50000,
        gem: 200,
        ruby: 50,
        stamina: 1000,
        maxStamina: 1000,
        beans: 5,
        beanLevel: 1,
        lastBeanHarvest: Date.now(),
        itemsBody,
        itemsBag: [
          { uid: this.uid(), tempId: 13, qty: 5, options: [[48, 100]], star: 0, maxStar: 0, upgrade: 0 },
          { uid: this.uid(), tempId: 457, qty: 2, options: [[30, 0]], star: 0, maxStar: 0, upgrade: 0 },
        ],
        itemsBox: [],
        skills: clsSkills,
        skillBar: clsSkills.slice(0, 5).map((s) => s.id),
        selectedSkillId: clsSkills[0]?.id ?? 0,
        intrinsic: { id: 0, p1: 0, p2: 0 },
        charms: {}, // charmId -> expireTs
        mabuEgg: { has: false, readyAt: 0 },
        dragonLastCall: 0,
        claimedQuyLaoGold: false,
        mainTaskIdx: 0,
        subTaskIdx: 0,
        subTaskCount: 0,
        sideTask: null, // { id, target, count, level }
        bossKills: 0,
        pvpPoints: 0,
        godMode: false,
        pet: {
          has: false,
          name: 'Đệ tử',
          isMabu: false,
          gender: p,
          head: 285,
          body: 286,
          leg: 287,
          status: 'follow', // follow | protect | attack | home
          fused: false,
          power: 2000,
          tiemNang: 2000,
          hpGoc: 180,
          mpGoc: 180,
          dameGoc: 20,
          hp: 180,
          maxHp: 180,
          dame: 20,
          x: 320,
          y: 432,
          facing: 1,
        },
      };

      this.player = player;
      this.recomputeStats();
      this.player.hp = this.player.maxHp;
      this.player.mp = this.player.maxMp;
      return player;
    },

    uid() {
      return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
    },

    rollBaseOptions(tempId) {
      const it = NRO.Assets.itemsById.get(tempId);
      if (!it) return [];
      if (it.type === 0) return [[47, Math.max(5, Math.round(it.powerReq / 20000) + 5)]];
      if (it.type === 1) return [[6, Math.max(40, Math.round(it.powerReq / 1000) + 50)]];
      if (it.type === 2) return [[0, Math.max(10, Math.round(it.powerReq / 3000) + 12)]];
      if (it.type === 3) return [[7, Math.max(30, Math.round(it.powerReq / 1200) + 40)]];
      if (it.type === 4) return [[14, 2]];
      return [];
    },

    recomputeStats() {
      const p = this.player;
      if (!p) return;

      let hp = p.hpGoc;
      let mp = p.mpGoc;
      let dame = p.dameGoc;
      let def = p.defGoc;
      let crit = p.critGoc;
      let hpPct = 0;
      let mpPct = 0;
      let damePct = 0;
      let defPct = 0;
      let tnPct = 0;
      let absorbHp = 0;
      let absorbMp = 0;

      for (const slot of Object.values(p.itemsBody)) {
        if (!slot || !slot.options) continue;
        const mult = 1 + (slot.upgrade || 0) * 0.12;
        for (const [oid, val] of slot.options) {
          const v = Math.round(val * mult);
          if (oid === 0) dame += v;
          else if (oid === 6 || oid === 22) hp += oid === 22 ? v * 1000 : v;
          else if (oid === 7 || oid === 23) mp += oid === 23 ? v * 1000 : v;
          else if (oid === 47) def += v;
          else if (oid === 14) crit += val;
          else if (oid === 50) damePct += val;
          else if (oid === 77) hpPct += val;
          else if (oid === 103) mpPct += val;
          else if (oid === 94) defPct += val;
          else if (oid === 95) absorbHp += val;
          else if (oid === 96) absorbMp += val;
          else if (oid === 101) tnPct += val;
        }
      }

      // Intrinsic passive bonus
      if (p.intrinsic && p.intrinsic.id > 0) {
        damePct += p.intrinsic.p1 || 0;
        crit += Math.min(20, Math.floor((p.intrinsic.p2 || 0) / 2));
      }

      // Transformation (Biến hình) or Fusion (Hợp thể Porata)
      const now = Date.now();
      if (p.transformedUntil > now) {
        hpPct += 100;
        mpPct += 100;
        damePct += 80;
      }
      if (p.pet?.has && p.pet.fused) {
        const petMaxHp = p.pet.hpGoc + Math.floor(p.pet.power / 10000);
        const petDame = p.pet.dameGoc + Math.floor(p.pet.power / 80000);
        hp += petMaxHp;
        dame += petDame;
        if (p.itemsBody[7]?.tempId === 921) {
          // Porata Cấp 2 bonus
          hpPct += 20;
          mpPct += 20;
          damePct += 20;
        }
      }

      // Charm TNSM
      if ((p.charms[213] || 0) > now) tnPct += 100; // Bùa trí tuệ
      if ((p.charms[214] || 0) > now) damePct += 100; // Bùa mạnh mẽ
      if ((p.charms[215] || 0) > now) defPct += 50; // Bùa da trâu

      p.maxHp = Math.max(50, Math.round(hp * (1 + hpPct / 100)));
      p.maxMp = Math.max(50, Math.round(mp * (1 + mpPct / 100)));
      p.dame = Math.max(10, Math.round(dame * (1 + damePct / 100)));
      p.def = Math.max(0, Math.round(def * (1 + defPct / 100)));
      p.crit = Math.min(95, crit);
      p.absorbHp = absorbHp;
      p.absorbMp = absorbMp;
      p.tnBoostPct = tnPct;

      if (p.hp > p.maxHp) p.hp = p.maxHp;
      if (p.mp > p.maxMp) p.mp = p.maxMp;

      if (p.pet?.has) {
        p.pet.maxHp = Math.max(100, p.pet.hpGoc + Math.floor(p.pet.power / 5000));
        p.pet.dame = Math.max(15, p.pet.dameGoc + Math.floor(p.pet.power / 35000));
        if (p.pet.hp > p.pet.maxHp) p.pet.hp = p.pet.maxHp;
      }
    },

    getCaption() {
      const pw = this.player?.power || 0;
      const caps = NRO.Assets.data.captions || [];
      const thresholds = [
        0, 1500, 15000, 150000, 1500000, 15000000, 150000000,
        1500000000, 5000000000, 10000000000, 20000000000,
        40000000000, 60000000000, 80000000000, 100000000000,
      ];
      let idx = 0;
      for (let i = 0; i < thresholds.length && i < caps.length; i++) {
        if (pw >= thresholds[i]) idx = i;
      }
      return caps[idx]?.name || 'Tân thủ';
    },

    getEquippedParts() {
      const p = this.player;
      const st = PLANET_STARTERS[p.planet] || PLANET_STARTERS[0];
      let head = p.head;
      let body = st.body;
      let leg = st.leg;

      const bodyIt = p.itemsBody[0] ? NRO.Assets.itemsById.get(p.itemsBody[0].tempId) : null;
      const legIt = p.itemsBody[1] ? NRO.Assets.itemsById.get(p.itemsBody[1].tempId) : null;
      const caiTrang = p.itemsBody[5] ? NRO.Assets.itemsById.get(p.itemsBody[5].tempId) : null;

      if (bodyIt && bodyIt.part >= 0) body = bodyIt.part;
      if (legIt && legIt.part >= 0) leg = legIt.part;
      if (caiTrang) {
        if (caiTrang.head >= 0) head = caiTrang.head;
        if (caiTrang.body >= 0) body = caiTrang.body;
        if (caiTrang.leg >= 0) leg = caiTrang.leg;
      }
      const flagIt = p.itemsBody[8] ? NRO.Assets.itemsById.get(p.itemsBody[8].tempId) : null;
      return { head, body, leg, flagIconId: flagIt?.iconId || 0 };
    },

    addItemToBag(tempId, qty = 1, options = null) {
      const p = this.player;
      const tpl = NRO.Assets.itemsById.get(tempId);
      if (!tpl) return false;
      const opts = options && options.length ? options : this.rollBaseOptions(tempId);

      if (tpl.stackable) {
        const existing = p.itemsBag.find((it) => it.tempId === tempId);
        if (existing) {
          existing.qty += qty;
          return true;
        }
      }

      const countToAdd = tpl.stackable ? 1 : qty;
      for (let i = 0; i < countToAdd; i++) {
        if (p.itemsBag.length >= 60) return false;
        p.itemsBag.push({
          uid: this.uid(),
          tempId,
          qty: tpl.stackable ? qty : 1,
          options: JSON.parse(JSON.stringify(opts)),
          star: 0,
          maxStar: 0,
          upgrade: 0,
        });
      }
      return true;
    },

    removeItemFromBag(uid, qty = 1) {
      const p = this.player;
      const idx = p.itemsBag.findIndex((x) => x.uid === uid);
      if (idx === -1) return false;
      p.itemsBag[idx].qty -= qty;
      if (p.itemsBag[idx].qty <= 0) p.itemsBag.splice(idx, 1);
      return true;
    },

    countItemInBag(tempId) {
      return this.player.itemsBag
        .filter((it) => it.tempId === tempId)
        .reduce((sum, it) => sum + (it.qty || 1), 0);
    },

    consumeItemTempId(tempId, qty = 1) {
      let rem = qty;
      const bag = this.player.itemsBag;
      for (let i = bag.length - 1; i >= 0 && rem > 0; i--) {
        if (bag[i].tempId !== tempId) continue;
        const take = Math.min(rem, bag[i].qty || 1);
        bag[i].qty -= take;
        rem -= take;
        if (bag[i].qty <= 0) bag.splice(i, 1);
      }
      return rem === 0;
    },

    formatOption(oid, param) {
      const tpl = NRO.Assets.data.options[String(oid)] || `Chỉ số #${oid}: +#`;
      return tpl.replace(/#/g, this.fmtNum(param));
    },

    fmtNum(n) {
      const v = Math.floor(Number(n) || 0);
      if (v >= 1e9) return (v / 1e9).toFixed(2).replace(/\.00$/, '') + ' Tỷ';
      if (v >= 1e6) return (v / 1e6).toFixed(2).replace(/\.00$/, '') + ' Tr';
      return v.toLocaleString('vi-VN');
    },

    gainPowerAndTN(baseVal) {
      const p = this.player;
      const mult = 1 + (p.tnBoostPct || 0) / 100;
      const gain = Math.max(1, Math.round(baseVal * mult * 5)); // Server exp x5 matching girlkun.properties!
      p.power += gain;
      p.tiemNang += gain;
      if (p.pet?.has && !p.pet.fused) {
        p.pet.power += Math.max(1, Math.round(gain * 0.6));
        p.pet.tiemNang += Math.max(1, Math.round(gain * 0.6));
      }
      return gain;
    },

    save() {
      if (!this.player) return;
      try {
        localStorage.setItem(SAVE_KEY, JSON.stringify(this.player));
      } catch (e) {
        console.warn('Save failed:', e);
      }
    },

    hasSaved() {
      return !!localStorage.getItem(SAVE_KEY);
    },

    load() {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      try {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed.planet !== 'number') return null;
        this.player = parsed;
        this.recomputeStats();
        return this.player;
      } catch {
        return null;
      }
    },

    exportJson() {
      this.save();
      return JSON.stringify(this.player, null, 2);
    },

    importJson(jsonStr) {
      const parsed = JSON.parse(jsonStr);
      if (!parsed || typeof parsed.planet !== 'number' || !parsed.name) {
        throw new Error('File save không hợp lệ!');
      }
      this.player = parsed;
      this.recomputeStats();
      this.save();
      return this.player;
    },
  };

  NRO.State = State;
})();
