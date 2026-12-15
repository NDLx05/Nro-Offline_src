(() => {
  'use strict';

  const NRO = (window.NRO = window.NRO || {});

  const UI = {
    activeModal: null,
    modalCtx: {},
    toastTimer: null,

    bindEvents() {
      document.getElementById('modal-close')?.addEventListener('click', () => this.closeModal());
      document.getElementById('modal-overlay')?.addEventListener('click', (e) => {
        if (e.target.id === 'modal-overlay') this.closeModal();
      });

      document.querySelectorAll('.nav-btn[data-modal]').forEach((btn) => {
        btn.addEventListener('click', () => this.openModal(btn.dataset.modal));
      });

      document.getElementById('btn-map-quick')?.addEventListener('click', () => this.openModal('maps'));
      document.getElementById('btn-task-go')?.addEventListener('click', () => this.openModal('tasks'));
      document.getElementById('boss-ticker')?.addEventListener('click', () => this.openModal('bosses'));
      document.getElementById('btn-bean')?.addEventListener('click', () => NRO.Systems.useBean());
      document.getElementById('btn-charge')?.addEventListener('click', () => {
        const p = NRO.State.player;
        if (!p) return;
        p.charging = !p.charging;
        this.refreshHud();
      });
      document.getElementById('btn-interact')?.addEventListener('click', () => NRO.World.interactNearest());
      document.getElementById('btn-dragon')?.addEventListener('click', () => NRO.Systems.openDragonWishes());

      document.getElementById('chat-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const inp = document.getElementById('chat-input');
        if (!inp) return;
        NRO.Systems.handleChatOrCommand(inp.value);
        inp.value = '';
        inp.blur();
      });

      // Touch buttons
      document.querySelectorAll('.touch-btn[data-key]').forEach((btn) => {
        const k = btn.dataset.key;
        const down = (e) => { e.preventDefault(); NRO.World.keys.add(k); };
        const up = (e) => { e.preventDefault(); NRO.World.keys.delete(k); };
        btn.addEventListener('touchstart', down, { passive: false });
        btn.addEventListener('touchend', up, { passive: false });
        btn.addEventListener('touchcancel', up, { passive: false });
        btn.addEventListener('mousedown', down);
        btn.addEventListener('mouseup', up);
        btn.addEventListener('mouseleave', up);
      });
      document.getElementById('btn-touch-attack')?.addEventListener('click', () => NRO.World.castSkill());
      document.getElementById('btn-touch-interact')?.addEventListener('click', () => NRO.World.interactNearest());
    },

    toast(msg) {
      const feed = document.getElementById('toast-feed');
      if (!feed) return;
      const el = document.createElement('div');
      el.className = 'toast-item';
      el.textContent = msg;
      feed.appendChild(el);
      while (feed.children.length > 4) feed.removeChild(feed.firstChild);
      setTimeout(() => el.remove(), 3600);
    },

    refreshHud() {
      const p = NRO.State.player;
      if (!p) return;
      const st = NRO.State.PLANET_STARTERS[p.planet] || NRO.State.PLANET_STARTERS[0];
      const setText = (id, v) => {
        const el = document.getElementById(id);
        if (el) el.textContent = v;
      };

      setText('hud-name', p.pet?.fused ? `${p.name} (Hợp thể)` : p.name);
      setText('hud-planet-tag', st.tag);
      setText('hud-caption', NRO.State.getCaption());
      setText('hud-hp-text', `${NRO.State.fmtNum(p.hp)}/${NRO.State.fmtNum(p.maxHp)}`);
      setText('hud-ki-text', `${NRO.State.fmtNum(p.mp)}/${NRO.State.fmtNum(p.maxMp)}`);
      setText('hud-power', NRO.State.fmtNum(p.power));
      setText('hud-tn', NRO.State.fmtNum(p.tiemNang));
      setText('hud-gold', NRO.State.fmtNum(p.gold));
      setText('hud-gem', NRO.State.fmtNum(p.gem));
      setText('hud-ruby', NRO.State.fmtNum(p.ruby));
      setText('hud-bean-count', String(p.beans));

      const hpFill = document.getElementById('hud-hp-fill');
      const kiFill = document.getElementById('hud-ki-fill');
      if (hpFill) hpFill.style.width = `${Math.max(0, Math.min(100, (p.hp / p.maxHp) * 100))}%`;
      if (kiFill) kiFill.style.width = `${Math.max(0, Math.min(100, (p.mp / p.maxMp) * 100))}%`;

      const mp = NRO.World.map;
      if (mp) {
        setText('hud-map-name', `${mp.name} [${mp.id}]`);
        setText('hud-zone-badge', `Khu ${p.zone}`);
      }

      const taskInfo = NRO.Systems.getCurrentTaskInfo();
      if (taskInfo?.sub) {
        setText('hud-task-text', `${taskInfo.sub.name} (${p.subTaskCount}/${taskInfo.sub.maxCount})`);
      }

      const chargeBtn = document.getElementById('btn-charge');
      if (chargeBtn) chargeBtn.classList.toggle('charging', !!p.charging);

      const dragonBtn = document.getElementById('btn-dragon');
      if (dragonBtn) dragonBtn.classList.toggle('hidden', !NRO.Systems.hasAll7DragonBalls());

      // Avatar icon
      const avCanvas = document.getElementById('hud-avatar-canvas');
      if (avCanvas) {
        const avIcon = NRO.Assets.data.headAvatars[String(p.head)] || 516;
        NRO.Assets.renderIconCanvas(avCanvas, avIcon, 42);
      }

      this.renderSkillBar();
      this.updateBossTicker();
    },

    renderSkillBar() {
      const p = NRO.State.player;
      const host = document.getElementById('skill-slots');
      if (!host || !p) return;
      const clsSkills = NRO.Assets.data.skills[String(p.planet)] || [];
      host.innerHTML = '';
      for (let i = 0; i < 5; i++) {
        const sid = p.skillBar[i];
        const skTpl = clsSkills.find((s) => s.id === sid) || clsSkills[i];
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'skill-slot' + (p.selectedSkillId === skTpl?.id ? ' active-skill' : '');
        btn.title = skTpl ? `${skTpl.name} (Phím ${i + 1})` : `Ô kỹ năng ${i + 1}`;

        const cap = document.createElement('span');
        cap.className = 'key-cap';
        cap.textContent = String(i + 1);
        btn.appendChild(cap);

        if (skTpl) {
          btn.appendChild(NRO.Assets.makeIconEl(skTpl.iconId, 34));
          const learned = p.skills.find((s) => s.id === skTpl.id);
          if (!learned || learned.point <= 0) {
            const lock = document.createElement('div');
            lock.className = 'skill-cd-mask';
            lock.textContent = 'Khóa';
            btn.appendChild(lock);
          }
          btn.addEventListener('click', () => {
            p.selectedSkillId = skTpl.id;
            NRO.World.castSkill(skTpl.id);
            this.renderSkillBar();
          });
        }
        host.appendChild(btn);
      }
    },

    updateBossTicker() {
      const el = document.getElementById('boss-ticker');
      const txt = document.getElementById('boss-ticker-text');
      if (!el || !txt) return;
      const list = NRO.World.activeBosses;
      if (!list.length) {
        el.classList.add('hidden');
        return;
      }
      const latest = list[list.length - 1];
      txt.textContent = `${latest.bossData.name} tại ${latest.mapName} [${latest.mapId}] (${list.length} Boss)`;
      el.classList.remove('hidden');
    },

    openModal(kind, ctx = {}) {
      this.activeModal = kind;
      this.modalCtx = ctx;
      const overlay = document.getElementById('modal-overlay');
      const title = document.getElementById('modal-title');
      const body = document.getElementById('modal-body');
      overlay.classList.remove('hidden');

      if (kind === 'bag') this.renderBagModal(title, body);
      else if (kind === 'skills') this.renderSkillsModal(title, body);
      else if (kind === 'tasks') this.renderTasksModal(title, body);
      else if (kind === 'pet') this.renderPetModal(title, body);
      else if (kind === 'shops') this.renderShopsModal(title, body);
      else if (kind === 'maps') this.renderMapsModal(title, body);
      else if (kind === 'bosses') this.renderBossesModal(title, body);
      else if (kind === 'combine') this.renderCombineModal(title, body);
      else if (kind === 'lucky') this.renderLuckyModal(title, body);
      else if (kind === 'arena') this.renderArenaModal(title, body);
      else if (kind === 'admin') this.renderAdminModal(title, body);
      else if (kind === 'settings') this.renderSettingsModal(title, body);
    },

    closeModal() {
      this.activeModal = null;
      document.getElementById('modal-overlay')?.classList.add('hidden');
    },

    showNpcDialog(npc, actions) {
      const overlay = document.getElementById('modal-overlay');
      const title = document.getElementById('modal-title');
      const body = document.getElementById('modal-body');
      overlay.classList.remove('hidden');
      title.textContent = npc.name;
      body.innerHTML = '';

      const headRow = document.createElement('div');
      headRow.style.cssText = 'display:flex;align-items:center;gap:12px;margin-bottom:14px;padding-bottom:12px;border-bottom:1px solid #d6be95';
      const box = document.createElement('div');
      box.className = 'icon-box';
      box.appendChild(NRO.Assets.makeIconEl(npc.avatar || 349, 40));
      headRow.appendChild(box);
      const greet = document.createElement('div');
      greet.innerHTML = `<strong>${this.esc(npc.name)}</strong><div class="item-desc">Xin chào chiến binh! Ngươi tìm ta có việc gì?</div>`;
      headRow.appendChild(greet);
      body.appendChild(headRow);

      const grid = document.createElement('div');
      grid.className = 'card-actions';
      grid.style.gap = '8px';
      for (const act of actions) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = act.primary ? 'btn-primary' : 'btn-ghost';
        b.textContent = act.label;
        b.disabled = !!act.disabled;
        b.addEventListener('click', act.onClick);
        grid.appendChild(b);
      }
      body.appendChild(grid);
    },

    showActionModal(titleText, htmlBody, actions) {
      const overlay = document.getElementById('modal-overlay');
      const title = document.getElementById('modal-title');
      const body = document.getElementById('modal-body');
      overlay.classList.remove('hidden');
      title.textContent = titleText;
      body.innerHTML = htmlBody;
      const row = document.createElement('div');
      row.className = 'card-actions';
      row.style.marginTop = '14px';
      for (const act of actions) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = act.primary ? 'btn-primary' : 'btn-ghost';
        b.textContent = act.label;
        b.disabled = !!act.disabled;
        b.addEventListener('click', act.onClick);
        row.appendChild(b);
      }
      body.appendChild(row);
    },

    showTextModal(titleText, plainText) {
      this.showActionModal(titleText, `<pre style="white-space:pre-wrap;font-family:inherit;line-height:1.5">${this.esc(plainText)}</pre>`, [
        { label: 'Đóng', primary: true, onClick: () => this.closeModal() },
      ]);
    },

    renderItemCard(entry, buttons = []) {
      const tpl = NRO.Assets.itemsById.get(entry.tempId) || { name: `#${entry.tempId}`, desc: '', iconId: 0 };
      const card = document.createElement('div');
      card.className = 'item-card';

      const ibox = document.createElement('div');
      ibox.className = 'icon-box';
      ibox.appendChild(NRO.Assets.makeIconEl(tpl.iconId, 38));
      if (entry.qty > 1) {
        const qb = document.createElement('span');
        qb.className = 'qty-badge';
        qb.textContent = `x${entry.qty}`;
        ibox.appendChild(qb);
      }
      card.appendChild(ibox);

      const info = document.createElement('div');
      info.className = 'item-info';
      const upg = entry.upgrade ? ` (+${entry.upgrade})` : '';
      const stars = entry.maxStar ? ` [${entry.star || 0}/${entry.maxStar}★]` : '';
      info.innerHTML = `<div class="item-title">${this.esc(tpl.name)}${upg}${stars}</div>`;
      if (tpl.desc) {
        info.innerHTML += `<div class="item-desc">${this.esc(tpl.desc)}</div>`;
      }
      if (entry.options && entry.options.length) {
        const optHtml = entry.options.map(([oid, val]) => this.esc(NRO.State.formatOption(oid, val))).join('<br>');
        info.innerHTML += `<div class="item-opts">${optHtml}</div>`;
      }
      if (buttons.length) {
        const actRow = document.createElement('div');
        actRow.className = 'card-actions';
        for (const bt of buttons) {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'mini-btn' + (bt.cls ? ` ${bt.cls}` : '');
          b.textContent = bt.label;
          b.addEventListener('click', bt.onClick);
          actRow.appendChild(b);
        }
        info.appendChild(actRow);
      }
      card.appendChild(info);
      return card;
    },

    renderBagModal(title, body) {
      const p = NRO.State.player;
      const tab = this.modalCtx.tab || 'bag';
      title.textContent = `Hành Trang & Trang Bị (${p.itemsBag.length}/60)`;
      body.innerHTML = '';

      const tabs = document.createElement('div');
      tabs.className = 'tabs-row';
      [
        { id: 'bag', label: `Hành trang (${p.itemsBag.length}/60)` },
        { id: 'body', label: 'Trang bị đang mặc' },
        { id: 'box', label: `Rương đồ (${p.itemsBox.length})` },
        { id: 'combine', label: 'Xưởng Bà Hạt Mít' },
      ].forEach((t) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'tab-btn' + (tab === t.id ? ' active' : '');
        b.textContent = t.label;
        b.addEventListener('click', () => {
          if (t.id === 'combine') this.openModal('combine');
          else this.openModal('bag', { tab: t.id });
        });
        tabs.appendChild(b);
      });
      body.appendChild(tabs);

      const grid = document.createElement('div');
      grid.className = 'item-grid';

      if (tab === 'bag') {
        if (!p.itemsBag.length) grid.innerHTML = '<p>Hành trang đang trống.</p>';
        for (const item of p.itemsBag) {
          grid.appendChild(
            this.renderItemCard(item, [
              { label: 'Dùng/Mặc', cls: 'primary', onClick: () => NRO.Systems.useOrEquipBagItem(item.uid) },
              {
                label: 'Cất rương',
                onClick: () => {
                  p.itemsBox.push(item);
                  p.itemsBag = p.itemsBag.filter((x) => x.uid !== item.uid);
                  NRO.State.save();
                  this.openModal('bag', { tab: 'bag' });
                },
              },
              {
                label: 'Bán',
                cls: 'danger',
                onClick: () => {
                  const tpl = NRO.Assets.itemsById.get(item.tempId);
                  const val = item.tempId === 457 ? 500000000 : Math.max(500, tpl?.gold || 2000);
                  p.gold += val;
                  NRO.State.removeItemFromBag(item.uid, 1);
                  NRO.State.save();
                  this.refreshHud();
                  this.toast(`Đã bán nhận +${NRO.State.fmtNum(val)} Vàng`);
                  this.openModal('bag', { tab: 'bag' });
                },
              },
            ])
          );
        }
      } else if (tab === 'body') {
        const slotNames = ['Áo', 'Quần', 'Găng', 'Giày', 'Rađa', 'Cải trang', 'Giáp tập', 'Bông tai Porata', 'Cờ / Linh thú'];
        for (let i = 0; i < 9; i++) {
          const item = p.itemsBody[i];
          if (item) {
            grid.appendChild(
              this.renderItemCard(item, [
                {
                  label: `Tháo (${slotNames[i]})`,
                  onClick: () => {
                    if (p.itemsBag.length >= 60) return this.toast('Hành trang đã đầy!');
                    p.itemsBag.push(item);
                    p.itemsBody[i] = null;
                    if (i === 7) p.pet.fused = false;
                    NRO.State.recomputeStats();
                    NRO.State.save();
                    this.refreshHud();
                    this.openModal('bag', { tab: 'body' });
                  },
                },
              ])
            );
          } else {
            const empty = document.createElement('div');
            empty.className = 'item-card';
            empty.innerHTML = `<div class="icon-box">—</div><div class="item-info"><div class="item-title">Ô ${slotNames[i]}</div><div class="item-desc">Chưa trang bị</div></div>`;
            grid.appendChild(empty);
          }
        }
      } else if (tab === 'box') {
        if (!p.itemsBox.length) grid.innerHTML = '<p>Rương đồ đang trống.</p>';
        for (const item of p.itemsBox) {
          grid.appendChild(
            this.renderItemCard(item, [
              {
                label: 'Lấy ra',
                cls: 'primary',
                onClick: () => {
                  if (p.itemsBag.length >= 60) return this.toast('Hành trang đầy!');
                  p.itemsBag.push(item);
                  p.itemsBox = p.itemsBox.filter((x) => x.uid !== item.uid);
                  NRO.State.save();
                  this.openModal('bag', { tab: 'box' });
                },
              },
            ])
          );
        }
      }

      body.appendChild(grid);
    },

    renderSkillsModal(title, body) {
      const p = NRO.State.player;
      title.textContent = `Kỹ Năng & Cộng Tiềm Năng (TN: ${NRO.State.fmtNum(p.tiemNang)})`;
      body.innerHTML = '';

      const wrap = document.createElement('div');
      wrap.className = 'split-cols';

      // Left: Base Stats Upgrade
      const left = document.createElement('div');
      left.className = 'section-box';
      left.innerHTML = `<h3>Chỉ Số Chiến Binh (Sức mạnh: ${NRO.State.fmtNum(p.power)})</h3>`;
      const statRows = [
        { key: 'hpGoc', label: 'HP Gốc', cur: p.hpGoc, total: p.maxHp, step: 20, cost: (v) => v * 2 + 1000 },
        { key: 'mpGoc', label: 'KI Gốc', cur: p.mpGoc, total: p.maxMp, step: 20, cost: (v) => v * 2 + 1000 },
        { key: 'dameGoc', label: 'Sức đánh', cur: p.dameGoc, total: p.dame, step: 5, cost: (v) => v * 100 + 2000 },
        { key: 'defGoc', label: 'Giáp', cur: p.defGoc, total: p.def, step: 2, cost: (v) => v * 500 + 5000 },
        { key: 'critGoc', label: 'Chí mạng %', cur: p.critGoc, total: p.crit, step: 1, cost: (v) => (v + 1) * 2000000 },
      ];
      for (const sr of statRows) {
        const row = document.createElement('div');
        row.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:6px;padding:6px 0;border-bottom:1px dashed #e2d2b5';
        const c1 = sr.cost(sr.cur);
        row.innerHTML = `<div><b>${sr.label}:</b> ${NRO.State.fmtNum(sr.cur)} <span style="color:#69543e">(Tổng: ${NRO.State.fmtNum(sr.total)})</span></div>`;
        const acts = document.createElement('div');
        acts.className = 'card-actions';
        [1, 10].forEach((mult) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'mini-btn primary';
          const totCost = c1 * mult;
          btn.textContent = `+${sr.step * mult} (${NRO.State.fmtNum(totCost)} TN)`;
          btn.addEventListener('click', () => {
            if (sr.key === 'critGoc' && p.critGoc >= 20) return this.toast('Chí mạng gốc tối đa 20%!');
            if (p.tiemNang < totCost) return this.toast('Không đủ Tiềm Năng!');
            p.tiemNang -= totCost;
            p[sr.key] += sr.step * mult;
            NRO.State.recomputeStats();
            NRO.State.save();
            this.refreshHud();
            this.openModal('skills');
          });
          acts.appendChild(btn);
        });
        row.appendChild(acts);
        left.appendChild(row);
      }

      // Right: Planet Skills
      const right = document.createElement('div');
      right.className = 'section-box';
      right.innerHTML = '<h3>Kỹ Năng Hành Tinh</h3>';
      const clsSkills = NRO.Assets.data.skills[String(p.planet)] || [];
      for (const skTpl of clsSkills) {
        const learned = p.skills.find((s) => s.id === skTpl.id) || { id: skTpl.id, point: 0 };
        const lvIdx = Math.min(skTpl.levels.length - 1, Math.max(0, learned.point));
        const nextLv = skTpl.levels[lvIdx];
        const card = document.createElement('div');
        card.className = 'item-card';
        card.style.marginBottom = '8px';

        const ib = document.createElement('div');
        ib.className = 'icon-box';
        ib.appendChild(NRO.Assets.makeIconEl(skTpl.iconId, 36));
        card.appendChild(ib);

        const inf = document.createElement('div');
        inf.className = 'item-info';
        inf.innerHTML = `
          <div class="item-title">${this.esc(skTpl.name)} (Lv.${learned.point}/${skTpl.maxPoint})</div>
          <div class="item-desc">${this.esc(skTpl.damInfo.replace('#', nextLv?.damage || 100))} • Cần SM: ${NRO.State.fmtNum(nextLv?.power_require || 1000)}</div>
        `;
        const acts = document.createElement('div');
        acts.className = 'card-actions';

        if (learned.point < skTpl.maxPoint) {
          const upBtn = document.createElement('button');
          upBtn.type = 'button';
          upBtn.className = 'mini-btn primary';
          const req = nextLv?.power_require || 1000;
          upBtn.textContent = learned.point === 0 ? `Học (SM ${NRO.State.fmtNum(req)})` : `Nâng Lv.${learned.point + 1}`;
          upBtn.addEventListener('click', () => {
            if (p.power < req && !p.godMode) return this.toast(`Cần Sức mạnh ${NRO.State.fmtNum(req)} để học!`);
            const ex = p.skills.find((s) => s.id === skTpl.id);
            if (ex) ex.point += 1;
            else p.skills.push({ id: skTpl.id, point: 1, lastCast: 0 });
            NRO.State.save();
            this.refreshHud();
            this.openModal('skills');
          });
          acts.appendChild(upBtn);
        }

        [1, 2, 3, 4, 5].forEach((slot) => {
          const sb = document.createElement('button');
          sb.type = 'button';
          sb.className = 'mini-btn' + (p.skillBar[slot - 1] === skTpl.id ? ' primary' : '');
          sb.textContent = `Ô${slot}`;
          sb.addEventListener('click', () => {
            p.skillBar[slot - 1] = skTpl.id;
            NRO.State.save();
            this.refreshHud();
            this.openModal('skills');
          });
          acts.appendChild(sb);
        });

        inf.appendChild(acts);
        card.appendChild(inf);
        right.appendChild(card);
      }

      wrap.appendChild(left);
      wrap.appendChild(right);
      body.appendChild(wrap);
    },

    renderTasksModal(title, body) {
      const p = NRO.State.player;
      title.textContent = 'Nhiệm Vụ Chính (33) & Bò Mộng (59)';
      body.innerHTML = '';

      const info = NRO.Systems.getCurrentTaskInfo();
      const topBox = document.createElement('div');
      topBox.className = 'section-box';
      topBox.style.marginBottom = '12px';
      if (info) {
        const subMap = info.sub?.map >= 0 ? NRO.Assets.mapsById.get(info.sub.map) : null;
        topBox.innerHTML = `
          <h3>Nhiệm Vụ Hiện Tại [${info.main.id + 1}/33]: ${this.esc(info.main.name)}</h3>
          <p style="margin:4px 0">${this.esc(info.main.detail)}</p>
          <p style="margin:4px 0"><b>Bước ${p.subTaskIdx + 1}:</b> ${this.esc(info.sub?.name || '')} (${p.subTaskCount}/${info.sub?.maxCount || 1})</p>
        `;
        const row = document.createElement('div');
        row.className = 'card-actions';
        if (subMap) {
          const go = document.createElement('button');
          go.type = 'button';
          go.className = 'mini-btn primary';
          go.textContent = `Bay tới ${subMap.name} [${subMap.id}]`;
          go.addEventListener('click', () => { this.closeModal(); NRO.World.loadMap(subMap.id); });
          row.appendChild(go);
        }
        const skip = document.createElement('button');
        skip.type = 'button';
        skip.className = 'mini-btn';
        skip.textContent = 'Hoàn thành bước này';
        skip.addEventListener('click', () => { NRO.Systems.advanceTaskProgress(999); this.openModal('tasks'); });
        row.appendChild(skip);
        topBox.appendChild(row);
      }
      body.appendChild(topBox);

      // Side Tasks (Bò Mộng)
      const sideBox = document.createElement('div');
      sideBox.className = 'section-box';
      sideBox.style.marginBottom = '12px';
      sideBox.innerHTML = `<h3>Nhiệm Vụ Bò Mộng (Phụ)</h3>`;
      if (p.sideTask) {
        const stTpl = NRO.Assets.data.tasksSide.find((s) => s.id === p.sideTask.id);
        sideBox.innerHTML += `<p>Đang làm: <b>${this.esc(stTpl?.name?.replace('%1', String(p.sideTask.target)) || '')}</b> (${p.sideTask.count}/${p.sideTask.target})</p>`;
        const cancel = document.createElement('button');
        cancel.type = 'button';
        cancel.className = 'mini-btn danger';
        cancel.textContent = 'Hủy nhiệm vụ phụ';
        cancel.addEventListener('click', () => { p.sideTask = null; NRO.State.save(); this.openModal('tasks'); });
        sideBox.appendChild(cancel);
      } else {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'mini-btn primary';
        btn.textContent = 'Nhận Nhiệm Vụ Bò Mộng Ngẫu Nhiên';
        btn.addEventListener('click', () => {
          const pool = NRO.Assets.data.tasksSide;
          const pick = pool[Math.floor(Math.random() * pool.length)];
          const lv = Math.min(4, Math.floor(Math.log10(Math.max(1000, p.power)) - 3));
          const rangeStr = pick.ranges[lv] || '5-10';
          const parts = rangeStr.split('-').map(Number);
          const target = Math.max(3, Math.min(35, parts[0] || 10));
          p.sideTask = { id: pick.id, target, count: 0, level: lv };
          NRO.State.save();
          this.openModal('tasks');
        });
        sideBox.appendChild(btn);
      }
      body.appendChild(sideBox);

      // List 33 main tasks
      const list = document.createElement('div');
      list.className = 'section-box';
      list.innerHTML = '<h3>Danh Sách 33 Nhiệm Vụ Chính (mad.sql)</h3>';
      for (const tk of NRO.Assets.data.tasksMain) {
        const done = tk.id < p.mainTaskIdx;
        const cur = tk.id === p.mainTaskIdx;
        const row = document.createElement('div');
        row.style.cssText = 'padding:4px 0;border-bottom:1px dashed #e7dac3;font-size:0.8rem';
        row.innerHTML = `${done ? '✅' : cur ? '👉' : '⬜'} <b>[${tk.id}] ${this.esc(tk.name)}</b> — ${this.esc(tk.detail)}`;
        list.appendChild(row);
      }
      body.appendChild(list);
    },

    renderPetModal(title, body) {
      const p = NRO.State.player;
      title.textContent = 'Đệ Tử & Hợp Thể Porata';
      body.innerHTML = '';
      if (!p.pet.has) {
        body.innerHTML = '<p>Bạn chưa có Đệ tử! Hãy gặp <b>Quy Lão Kame</b> ở Đảo Kame (Map 5) để nhận Đệ tử miễn phí, hoặc nhận ngay bên dưới.</p>';
        const row = document.createElement('div');
        row.className = 'card-actions';
        [
          { label: 'Nhận Đệ tử Thường', mabu: false },
          { label: 'Mở Trứng Đệ tử Mabư', mabu: true },
        ].forEach((opt) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'btn-primary';
          b.textContent = opt.label;
          b.addEventListener('click', () => {
            NRO.Systems.grantPet(opt.mabu);
            this.openModal('pet');
          });
          row.appendChild(b);
        });
        body.appendChild(row);
        return;
      }

      const pet = p.pet;
      body.innerHTML = `
        <div class="section-box" style="margin-bottom:12px">
          <h3>${this.esc(pet.name)} ${pet.isMabu ? '(Mabư)' : ''} ${pet.fused ? '— [ĐANG HỢP THỂ]' : ''}</h3>
          <p>Sức mạnh: <b>${NRO.State.fmtNum(pet.power)}</b> • HP: <b>${NRO.State.fmtNum(pet.maxHp)}</b> • Sức đánh: <b>${NRO.State.fmtNum(pet.dame)}</b></p>
          <p>Trạng thái hiện tại: <b>${pet.status}</b></p>
        </div>
      `;
      const row = document.createElement('div');
      row.className = 'card-actions';
      [
        { st: 'follow', label: 'Đi theo' },
        { st: 'protect', label: 'Bảo vệ' },
        { st: 'attack', label: 'Tấn công' },
        { st: 'home', label: 'Về nhà' },
      ].forEach((m) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'mini-btn' + (pet.status === m.st && !pet.fused ? ' primary' : '');
        b.textContent = m.label;
        b.addEventListener('click', () => {
          pet.status = m.st;
          pet.fused = false;
          NRO.State.recomputeStats();
          NRO.State.save();
          this.refreshHud();
          this.openModal('pet');
        });
        row.appendChild(b);
      });

      const fuseBtn = document.createElement('button');
      fuseBtn.type = 'button';
      fuseBtn.className = 'mini-btn primary';
      fuseBtn.textContent = pet.fused ? 'Tách Hợp Thể' : 'Hợp Thể (Bông tai Porata)';
      fuseBtn.addEventListener('click', () => {
        NRO.Systems.handleChatOrCommand('bien hinh');
        this.openModal('pet');
      });
      row.appendChild(fuseBtn);

      const renBtn = document.createElement('button');
      renBtn.type = 'button';
      renBtn.className = 'mini-btn';
      renBtn.textContent = 'Đổi tên (thành Mabư VIP)';
      renBtn.addEventListener('click', () => {
        pet.isMabu = true;
        pet.head = 297; pet.body = 298; pet.leg = 299;
        pet.name = 'Mabư Đệ Tử';
        NRO.State.save();
        this.openModal('pet');
      });
      row.appendChild(renBtn);
      body.appendChild(row);
    },

    renderShopsModal(title, body) {
      const shops = NRO.Assets.data.shops;
      const curShopId = this.modalCtx.shopId || shops[0]?.id || 1;
      const shop = NRO.Assets.shopsById.get(curShopId) || shops[0];
      title.textContent = `Cửa Hàng (${shops.length} Shop thật từ mad.sql)`;
      body.innerHTML = '';

      const shopRow = document.createElement('div');
      shopRow.className = 'tabs-row';
      for (const sh of shops) {
        if (!sh.tabs.some((t) => t.items.length > 0)) continue;
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'tab-btn' + (sh.id === shop.id ? ' active' : '');
        b.textContent = sh.tag;
        b.addEventListener('click', () => this.openModal('shops', { shopId: sh.id }));
        shopRow.appendChild(b);
      }
      body.appendChild(shopRow);

      const nonEmptyTabs = shop.tabs.filter((t) => t.items.length > 0);
      const curTabId = this.modalCtx.tabId && nonEmptyTabs.some((t) => t.id === this.modalCtx.tabId)
        ? this.modalCtx.tabId
        : nonEmptyTabs[0]?.id;

      if (nonEmptyTabs.length > 1) {
        const subRow = document.createElement('div');
        subRow.className = 'tabs-row';
        for (const tb of nonEmptyTabs) {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'tab-btn' + (tb.id === curTabId ? ' active' : '');
          b.textContent = tb.name;
          b.addEventListener('click', () => this.openModal('shops', { shopId: shop.id, tabId: tb.id }));
          subRow.appendChild(b);
        }
        body.appendChild(subRow);
      }

      const activeTab = nonEmptyTabs.find((t) => t.id === curTabId);
      const grid = document.createElement('div');
      grid.className = 'item-grid';
      if (!activeTab || !activeTab.items.length) {
        grid.innerHTML = '<p>Cửa hàng này chưa có vật phẩm.</p>';
      } else {
        for (const it of activeTab.items) {
          const tpl = NRO.Assets.itemsById.get(it.tempId);
          const cost = Math.max(0, it.cost || tpl?.gold || tpl?.gem || 1000);
          const curLabel = it.typeSell === 1 ? 'Ngọc' : (it.typeSell === 3 || (shop.tag || '').includes('RUBY')) ? 'Hồng ngọc' : 'Vàng';
          grid.appendChild(
            this.renderItemCard(
              { tempId: it.tempId, qty: 1, options: it.options },
              [{
                label: `Mua (${NRO.State.fmtNum(cost)} ${curLabel})`,
                cls: 'primary',
                onClick: () => NRO.Systems.buyShopItem(shop.id, activeTab.id, it.id),
              }]
            )
          );
        }
      }
      body.appendChild(grid);
    },

    renderMapsModal(title, body) {
      title.textContent = `Bản Đồ Thế Giới (${NRO.Assets.data.maps.length} Maps)`;
      body.innerHTML = '';

      const bar = document.createElement('div');
      bar.className = 'filter-bar';
      const search = document.createElement('input');
      search.placeholder = 'Tìm tên bản đồ hoặc ID (vd: Kame, Xên, 146)...';
      const sel = document.createElement('select');
      sel.innerHTML = `
        <option value="all">Tất cả hành tinh (${NRO.Assets.data.maps.length})</option>
        <option value="0">Trái Đất</option>
        <option value="1">Namếc</option>
        <option value="2">Xayda</option>
      `;
      bar.appendChild(search);
      bar.appendChild(sel);
      body.appendChild(bar);

      const grid = document.createElement('div');
      grid.className = 'item-grid';
      body.appendChild(grid);

      const renderList = () => {
        const q = this.normalizeVi(search.value.trim());
        const pl = sel.value;
        grid.innerHTML = '';
        const list = NRO.Assets.data.maps.filter((m) => {
          if (pl !== 'all' && String(m.planet) !== pl) return false;
          if (q && !this.normalizeVi(m.name).includes(q) && String(m.id) !== q) return false;
          return true;
        });
        for (const mp of list) {
          const plName = mp.planet === 1 ? 'Namếc' : mp.planet === 2 ? 'Xayda' : 'Trái Đất';
          const card = document.createElement('div');
          card.className = 'item-card';
          card.innerHTML = `
            <div class="item-info">
              <div class="item-title">[${mp.id}] ${this.esc(mp.name)}</div>
              <div class="item-desc">${plName} • Quái: ${mp.mobs.length} • NPC: ${mp.npcs.length}</div>
            </div>
          `;
          const go = document.createElement('button');
          go.type = 'button';
          go.className = 'mini-btn primary';
          go.textContent = 'Bay tới';
          go.addEventListener('click', () => {
            this.closeModal();
            NRO.World.loadMap(mp.id);
          });
          card.appendChild(go);
          grid.appendChild(card);
        }
      };

      search.addEventListener('input', renderList);
      sel.addEventListener('change', renderList);
      renderList();
    },

    renderBossesModal(title, body) {
      title.textContent = `Săn Boss Thế Giới (${NRO.Assets.bosses.length} Boss từ mad.jar)`;
      body.innerHTML = '';

      const activeBox = document.createElement('div');
      activeBox.className = 'section-box';
      activeBox.style.marginBottom = '12px';
      activeBox.innerHTML = `<h3>Boss Đang Xuất Hiện (${NRO.World.activeBosses.length})</h3>`;
      if (!NRO.World.activeBosses.length) {
        activeBox.innerHTML += '<p>Hiện chưa có Boss nào trên bản đồ.</p>';
      } else {
        for (const ab of NRO.World.activeBosses) {
          const row = document.createElement('div');
          row.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;padding:4px 0;border-bottom:1px dashed #e2d2b5';
          row.innerHTML = `<span><b>${this.esc(ab.bossData.name)}</b> tại <b>${this.esc(ab.mapName)} [${ab.mapId}]</b> (HP: ${NRO.State.fmtNum(ab.hp)})</span>`;
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'mini-btn primary';
          btn.textContent = 'Tới săn ngay';
          btn.addEventListener('click', () => {
            this.closeModal();
            NRO.World.loadMap(ab.mapId, Math.max(80, ab.x - 90), ab.y);
          });
          row.appendChild(btn);
          activeBox.appendChild(row);
        }
      }
      body.appendChild(activeBox);

      const search = document.createElement('input');
      search.className = 'text-input';
      search.style.marginBottom = '10px';
      search.placeholder = 'Tìm tên Boss (vd: Broly, Black, Fide, Beerus, Doraemon, Xên)...';
      body.appendChild(search);

      const grid = document.createElement('div');
      grid.className = 'item-grid';
      body.appendChild(grid);

      const renderCatalog = () => {
        const q = this.normalizeVi(search.value.trim());
        grid.innerHTML = '';
        for (const b of NRO.Assets.bosses) {
          if (q && !this.normalizeVi(b.name).includes(q) && !b.key.toLowerCase().includes(q)) continue;
          const hp = b.hp?.[0] || 0;
          const maps = (b.mapJoin || []).slice(0, 3).map((id) => NRO.Assets.mapsById.get(id)?.name || `#${id}`).join(', ');
          const card = document.createElement('div');
          card.className = 'item-card';
          card.innerHTML = `
            <div class="item-info">
              <div class="item-title">${this.esc(b.name)}</div>
              <div class="item-desc">HP: ${NRO.State.fmtNum(hp)} • Dame: ${NRO.State.fmtNum(b.dame)}</div>
              <div class="item-opts">Khu vực: ${this.esc(maps || 'Ngẫu nhiên')}</div>
            </div>
          `;
          const sp = document.createElement('button');
          sp.type = 'button';
          sp.className = 'mini-btn primary';
          sp.textContent = 'Gọi tại đây';
          sp.addEventListener('click', () => {
            NRO.World.spawnBossOnMap(b, NRO.World.map.id);
            this.closeModal();
          });
          card.appendChild(sp);
          grid.appendChild(card);
        }
      };
      search.addEventListener('input', renderCatalog);
      renderCatalog();
    },

    renderCombineModal(title, body) {
      const p = NRO.State.player;
      const tab = this.modalCtx.ctab || 'phale';
      title.textContent = 'Xưởng Chế Tác — Bà Hạt Mít';
      body.innerHTML = '';

      const tabs = document.createElement('div');
      tabs.className = 'tabs-row';
      [
        { id: 'phale', label: 'Pha lê hóa (1→7★)' },
        { id: 'ep', label: 'Ép sao pha lê' },
        { id: 'nangcap', label: 'Nâng cấp đồ (+1→+7)' },
        { id: 'porata', label: 'Porata Cấp 2 & Nhập Ngọc Rồng' },
      ].forEach((t) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'tab-btn' + (tab === t.id ? ' active' : '');
        b.textContent = t.label;
        b.addEventListener('click', () => this.openModal('combine', { ctab: t.id }));
        tabs.appendChild(b);
      });
      body.appendChild(tabs);

      const gearList = p.itemsBag.filter((it) => {
        const tpl = NRO.Assets.itemsById.get(it.tempId);
        return tpl && [0, 1, 2, 3, 4].includes(tpl.type);
      });

      const grid = document.createElement('div');
      grid.className = 'item-grid';

      if (tab === 'phale') {
        if (!gearList.length) grid.innerHTML = '<p>Hãy tháo hoặc để Áo/Quần/Găng/Giày/Rađa trong Hành trang để Pha lê hóa.</p>';
        for (const g of gearList) {
          grid.appendChild(
            this.renderItemCard(g, [{
              label: g.maxStar >= 7 ? 'Đã tối đa 7★' : `Đục lỗ ${g.maxStar + 1}★ (1 Tr Vàng)`,
              cls: 'primary',
              onClick: () => {
                if (g.maxStar >= 7) return;
                if (p.gold < 1000000) return this.toast('Cần 1.000.000 Vàng!');
                p.gold -= 1000000;
                const chance = Math.max(0.25, 0.9 - g.maxStar * 0.1);
                if (Math.random() <= chance) {
                  g.maxStar += 1;
                  this.toast(`Thành công! Trang bị đạt ${g.maxStar} sao pha lê.`);
                } else {
                  this.toast('Pha lê hóa thất bại, thử lại nhé!');
                }
                NRO.State.save();
                this.refreshHud();
                this.openModal('combine', { ctab: 'phale' });
              },
            }])
          );
        }
      } else if (tab === 'ep') {
        const spls = p.itemsBag.filter((it) => it.tempId >= 441 && it.tempId <= 447);
        if (!gearList.length || !spls.length) {
          grid.innerHTML = '<p>Cần có trang bị đã đục lỗ sao (★) và Sao pha lê (ID 441–447) trong Hành trang.</p>';
        } else {
          const spl = spls[0];
          const splEffects = { 441: [95, 5], 442: [96, 5], 443: [14, 2], 444: [50, 3], 445: [77, 5], 446: [103, 5], 447: [101, 5] };
          for (const g of gearList) {
            if ((g.star || 0) >= (g.maxStar || 0)) continue;
            grid.appendChild(
              this.renderItemCard(g, [{
                label: `Ép ${NRO.Assets.itemsById.get(spl.tempId)?.name || 'Sao pha lê'}`,
                cls: 'primary',
                onClick: () => {
                  const eff = splEffects[spl.tempId] || [50, 3];
                  NRO.State.removeItemFromBag(spl.uid, 1);
                  g.star = (g.star || 0) + 1;
                  g.options.push(eff);
                  NRO.State.save();
                  this.toast('Ép sao pha lê thành công!');
                  this.openModal('combine', { ctab: 'ep' });
                },
              }])
            );
          }
        }
      } else if (tab === 'nangcap') {
        const stones = p.itemsBag.filter((it) => it.tempId >= 220 && it.tempId <= 224);
        if (!gearList.length) grid.innerHTML = '<p>Chưa có trang bị trong Hành trang.</p>';
        for (const g of gearList) {
          grid.appendChild(
            this.renderItemCard(g, [{
              label: g.upgrade >= 7 ? 'Tối đa +7' : `Nâng cấp +${(g.upgrade || 0) + 1} (Cần 1 Đá + 500K Vàng)`,
              cls: 'primary',
              onClick: () => {
                if ((g.upgrade || 0) >= 7) return;
                if (!stones.length) return this.toast('Cần Đá nâng cấp (ID 220–224) từ đánh quái/Boss!');
                if (p.gold < 500000) return this.toast('Cần 500.000 Vàng!');
                p.gold -= 500000;
                NRO.State.removeItemFromBag(stones[0].uid, 1);
                g.upgrade = (g.upgrade || 0) + 1;
                NRO.State.save();
                this.refreshHud();
                this.toast(`Nâng cấp thành công lên +${g.upgrade}!`);
                this.openModal('combine', { ctab: 'nangcap' });
              },
            }])
          );
        }
      } else if (tab === 'porata') {
        const box = document.createElement('div');
        box.className = 'section-box';
        box.innerHTML = `
          <h3>Nâng Cấp Porata &amp; Nhập Ngọc Rồng</h3>
          <p>• Nâng cấp <b>Bông tai Porata (ID 454)</b> lên <b>Porata Cấp 2 (ID 921)</b>: cần 1 Porata Cấp 1 + 50 Ngọc xanh (+20% toàn chỉ số khi Hợp thể).</p>
          <p>• Nhập 7 viên Ngọc Rồng cấp thấp thành 1 viên cấp cao hơn (ví dụ 7 viên 2★ → 1 viên 1★).</p>
        `;
        const row = document.createElement('div');
        row.className = 'card-actions';

        const upPorata = document.createElement('button');
        upPorata.type = 'button';
        upPorata.className = 'mini-btn primary';
        upPorata.textContent = 'Nâng Bông tai Porata → Cấp 2 (50 Ngọc)';
        upPorata.addEventListener('click', () => {
          if (NRO.State.countItemInBag(454) < 1) return this.toast('Hãy tháo Bông tai Porata (ID 454) vào Hành trang trước!');
          if (p.gem < 50) return this.toast('Cần 50 Ngọc xanh!');
          p.gem -= 50;
          NRO.State.consumeItemTempId(454, 1);
          NRO.State.addItemToBag(921, 1, [[50, 12], [77, 12], [103, 12]]);
          NRO.State.save();
          this.refreshHud();
          this.toast('Chúc mừng! Đã nâng cấp thành công Bông tai Porata Cấp 2!');
          this.openModal('combine', { ctab: 'porata' });
        });
        row.appendChild(upPorata);

        for (let db = 20; db >= 15; db--) {
          const cnt = NRO.State.countItemInBag(db);
          if (cnt >= 7) {
            const mBtn = document.createElement('button');
            mBtn.type = 'button';
            mBtn.className = 'mini-btn';
            mBtn.textContent = `Nhập 7 viên ${db - 13}★ → 1 viên ${db - 14}★`;
            mBtn.addEventListener('click', () => {
              NRO.State.consumeItemTempId(db, 7);
              NRO.State.addItemToBag(db - 1, 1);
              NRO.State.save();
              this.toast(`Đã nhập thành 1 viên Ngọc Rồng ${db - 14} sao!`);
              this.openModal('combine', { ctab: 'porata' });
            });
            row.appendChild(mBtn);
          }
        }
        box.appendChild(row);
        body.appendChild(box);
        return;
      }

      body.appendChild(grid);
    },

    renderLuckyModal(title, body) {
      const p = NRO.State.player;
      title.textContent = 'Vòng Quay May Mắn (Thượng Đế)';
      body.innerHTML = `
        <p>Quay thưởng bằng Vàng (100.000 Vàng/lượt) để nhận <b>Thỏi vàng, Ngọc Rồng, Cải trang, Đá nâng cấp, Bông tai Porata</b>.</p>
        <div class="card-actions" style="margin-bottom:14px">
          <button id="spin-1" type="button" class="btn-primary">Quay x1 (100K Vàng)</button>
          <button id="spin-5" type="button" class="btn-secondary">Quay x5 (500K Vàng)</button>
        </div>
        <div id="lucky-results" class="item-grid"></div>
      `;
      const doSpin = (times) => {
        const cost = times * 100000;
        if (p.gold < cost) return this.toast(`Cần ${NRO.State.fmtNum(cost)} Vàng!`);
        p.gold -= cost;
        const pool = [457, 14, 15, 16, 17, 18, 19, 20, 220, 221, 441, 444, 454, 599, 600, 618];
        const resGrid = document.getElementById('lucky-results');
        resGrid.innerHTML = '';
        for (let i = 0; i < times; i++) {
          const id = pool[Math.floor(Math.random() * pool.length)];
          NRO.State.addItemToBag(id, 1);
          resGrid.appendChild(this.renderItemCard({ tempId: id, qty: 1, options: NRO.State.rollBaseOptions(id) }));
        }
        NRO.State.save();
        this.refreshHud();
        this.toast(`Đã quay ${times} lần và chuyển quà vào Hành trang!`);
      };
      document.getElementById('spin-1').addEventListener('click', () => doSpin(1));
      document.getElementById('spin-5').addEventListener('click', () => doSpin(5));
    },

    renderArenaModal(title, body) {
      const p = NRO.State.player;
      title.textContent = `Võ Đài Sinh Tử & Rồng Thần (Điểm PvP: ${p.pvpPoints})`;
      body.innerHTML = `
        <div class="section-box" style="margin-bottom:12px">
          <h3>Triệu Hồi Rồng Thần</h3>
          <p>Thu thập đủ 7 viên Ngọc Rồng 1★ → 7★ (ID 14–20) để gọi Rồng Thần ước điều ước lớn.</p>
          <button id="arena-dragon-btn" type="button" class="btn-primary">Gọi Rồng Thần Ngay</button>
        </div>
        <div class="section-box">
          <h3>Thách Đấu Võ Đài (Đấu Bot)</h3>
          <p>Chọn đối thủ bên dưới để triệu hồi lên sàn đấu hiện tại:</p>
          <div id="arena-list" class="item-grid"></div>
        </div>
      `;
      document.getElementById('arena-dragon-btn').addEventListener('click', () => NRO.Systems.openDragonWishes());
      const keys = ['KUKU', 'TIEU_DOI_TRUONG', 'FIDE_DAI_CA_1', 'XEN_BO_HUNG_3', 'BROLY_4', 'BLACK_GOKU', 'CUMBER', 'THAN_HUY_DIET'];
      const list = document.getElementById('arena-list');
      for (const k of keys) {
        const b = NRO.Assets.bosses.find((x) => x.key === k);
        if (!b) continue;
        const card = document.createElement('div');
        card.className = 'item-card';
        card.innerHTML = `<div class="item-info"><div class="item-title">${this.esc(b.name)}</div><div class="item-desc">HP: ${NRO.State.fmtNum(b.hp?.[0] || 0)}</div></div>`;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'mini-btn primary';
        btn.textContent = 'Thách đấu';
        btn.addEventListener('click', () => {
          this.closeModal();
          NRO.World.loadMap(129, 320, 360); // Võ đài đại hội
          const inst = NRO.World.spawnBossOnMap(b, 129, 580, 360, true);
          NRO.World.activeBosses.pop();
          NRO.World.arenaBoss = inst;
          this.toast(`Trận đấu Võ Đài với ${b.name} bắt đầu!`);
        });
        card.appendChild(btn);
        list.appendChild(card);
      }
    },

    renderAdminModal(title, body) {
      const p = NRO.State.player;
      title.textContent = 'Quản Trị Admin MAD (Chế độ Offline)';
      body.innerHTML = `
        <div class="section-box" style="margin-bottom:12px">
          <h3>Buff Nhanh &amp; Thử Nghiệm Toàn Bộ Tính Năng</h3>
          <div class="card-actions" id="admin-quick-btns"></div>
        </div>
        <div class="section-box">
          <h3>Tìm &amp; Lấy Bất Kỳ Vật Phẩm Nào (2.033 Items trong mad.sql)</h3>
          <input id="admin-item-search" class="text-input" placeholder="Tìm tên item hoặc ID (vd: Porata, Thần linh, Cải trang, Đậu, Hủy diệt)..." style="margin-bottom:10px" />
          <div id="admin-item-results" class="item-grid"></div>
        </div>
      `;

      const quick = [
        { label: '+1 Tỷ Vàng', fn: () => { p.gold += 1000000000; } },
        { label: '+1.000 Ngọc & HN', fn: () => { p.gem += 1000; p.ruby += 1000; } },
        { label: '+50 Tr Sức Mạnh & TN', fn: () => { p.power += 50000000; p.tiemNang += 50000000; } },
        { label: '+Đủ 7 Ngọc Rồng (1★-7★)', fn: () => { for (let id = 14; id <= 20; id++) NRO.State.addItemToBag(id, 1); } },
        { label: '+Porata Cấp 2 & Đệ Mabư', fn: () => { NRO.State.addItemToBag(921, 1, [[50, 15], [77, 15]]); NRO.Systems.grantPet(true); } },
        { label: p.godMode ? 'Tắt Bất Tử (God)' : 'Bật Bất Tử (God)', fn: () => { p.godMode = !p.godMode; } },
        { label: 'Mở Khóa Tất Cả Kỹ Năng', fn: () => { p.skills.forEach((s) => { s.point = 7; }); } },
      ];
      const qBox = document.getElementById('admin-quick-btns');
      for (const q of quick) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'mini-btn primary';
        b.textContent = q.label;
        b.addEventListener('click', () => {
          q.fn();
          NRO.State.recomputeStats();
          NRO.State.save();
          this.refreshHud();
          this.toast(`Admin MAD: Đã thực hiện "${q.label}"!`);
          this.openModal('admin');
        });
        qBox.appendChild(b);
      }

      const search = document.getElementById('admin-item-search');
      const resGrid = document.getElementById('admin-item-results');
      const renderItems = () => {
        const q = this.normalizeVi(search.value.trim());
        resGrid.innerHTML = '';
        let count = 0;
        for (const it of NRO.Assets.data.items) {
          if (q && !this.normalizeVi(it.name).includes(q) && String(it.id) !== q) continue;
          resGrid.appendChild(
            this.renderItemCard({ tempId: it.id, qty: 1, options: NRO.State.rollBaseOptions(it.id) }, [{
              label: `Lấy [${it.id}]`,
              cls: 'primary',
              onClick: () => {
                NRO.State.addItemToBag(it.id, 1);
                NRO.State.save();
                this.toast(`GET [${it.name}] SUCCESS!`);
              },
            }])
          );
          if (++count >= 24) break;
        }
      };
      search.addEventListener('input', renderItems);
      renderItems();
    },

    renderSettingsModal(title, body) {
      title.textContent = 'Lưu Dữ Liệu & Phím Tắt';
      body.innerHTML = `
        <div class="section-box" style="margin-bottom:12px">
          <h3>Quản Lý Bản Lưu (LocalStorage &amp; JSON)</h3>
          <div class="card-actions">
            <button id="set-save-now" type="button" class="btn-primary">Lưu Ngay</button>
            <button id="set-export" type="button" class="btn-secondary">Tải File Save (.json)</button>
            <label class="btn-ghost" for="set-import">Nhập Save (.json)<input id="set-import" type="file" accept=".json" hidden /></label>
            <button id="set-new-char" type="button" class="mini-btn danger">Tạo Lại Nhân Vật Mới</button>
          </div>
        </div>
        <div class="section-box">
          <h3>Điều Khiển &amp; Lệnh Chat Nhanh</h3>
          <ul style="margin:6px 0;padding-left:18px;line-height:1.6">
            <li><b>Di chuyển / Bay:</b> Phím mũi tên hoặc <code>W A S D</code> (hoặc chạm/click trên màn hình)</li>
            <li><b>Đánh / Dùng chiêu:</b> Phím <code>1 – 5</code> hoặc <code>Space</code></li>
            <li><b>Tụ KI hồi HP/MP:</b> Phím <code>Q</code> • <b>Ăn Đậu Thần:</b> Phím <code>F</code> • <b>Tương tác NPC / Nhặt / Cổng:</b> Phím <code>E</code></li>
            <li><b>Lệnh chat MAD (giống <code>mad.jar</code>):</b> <code>mad</code>, <code>m &lt;id&gt;</code>, <code>i &lt;id&gt;</code>, <code>up &lt;số&gt;</code>, <code>boss</code>, <code>di theo</code>, <code>tan cong</code>, <code>bien hinh</code></li>
          </ul>
        </div>
      `;
      document.getElementById('set-save-now').addEventListener('click', () => {
        NRO.State.save();
        this.toast('Đã lưu tiến trình vào trình duyệt!');
      });
      document.getElementById('set-export').addEventListener('click', () => {
        const blob = new Blob([NRO.State.exportJson()], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `nro_save_${NRO.State.player.name}.json`;
        a.click();
      });
      document.getElementById('set-import').addEventListener('change', async (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        try {
          NRO.State.importJson(await f.text());
          this.closeModal();
          NRO.World.loadMap(NRO.State.player.mapId, NRO.State.player.x, NRO.State.player.y);
          this.toast('Đã nạp file save thành công!');
        } catch (err) {
          this.toast(err.message);
        }
      });
      document.getElementById('set-new-char').addEventListener('click', () => {
        localStorage.removeItem('nro_mad_web_save_v1');
        location.reload();
      });
    },

    normalizeVi(s) {
      return String(s ?? '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/gi, 'd')
        .toLowerCase();
    },

    esc(s) {
      return String(s ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    },
  };

  NRO.UI = UI;
})();
