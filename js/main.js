(() => {
  'use strict';

  const NRO = (window.NRO = window.NRO || {});

  let chosenPlanet = 0;
  let chosenHead = 64;
  let previewAnimId = null;

  function renderCreationPreview() {
    const c = document.getElementById('preview-canvas');
    if (!c) return;
    const ctx = c.getContext('2d');
    const st = NRO.State.PLANET_STARTERS[chosenPlanet] || NRO.State.PLANET_STARTERS[0];
    ctx.clearRect(0, 0, c.width, c.height);
    const frame = Math.floor(performance.now() / 420) % 2;
    const pose = frame === 0 ? 'stand0' : 'stand1';
    NRO.Assets.drawCharParts(ctx, chosenHead, st.body, st.leg, c.width / 2, c.height - 32, 1, pose, {
      scale: 2.2,
      auraColor: 'rgba(250, 204, 21, 0.32)',
    });
    if (!document.getElementById('create-screen').classList.contains('hidden')) {
      previewAnimId = requestAnimationFrame(renderCreationPreview);
    }
  }

  function refreshHairPicker() {
    const host = document.getElementById('hair-picker');
    const desc = document.getElementById('preview-planet-desc');
    const descs = {
      0: 'Hành tinh Trái Đất: Tốc độ & Kamejoko cân bằng, có Thái Dương Hạ San làm choáng.',
      1: 'Hành tinh Namếc: Có Trị Thương hồi máu, Liên Hoàn & Đẻ trứng đệ tử sớm.',
      2: 'Hành tinh Xayda: Sức đánh bùng nổ, Biến Khỉ Khổng Lồ & Tự phát nổ.',
    };
    if (desc) desc.textContent = descs[chosenPlanet] || '';
    if (!host) return;
    host.innerHTML = '';
    const heads = NRO.State.PLANET_STARTERS[chosenPlanet]?.heads || [64, 30, 31];
    if (!heads.includes(chosenHead)) chosenHead = heads[0];

    heads.forEach((hid, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'hair-btn' + (hid === chosenHead ? ' active' : '');
      const avIcon = NRO.Assets.data.headAvatars[String(hid)] || 516;
      btn.appendChild(NRO.Assets.makeIconEl(avIcon, 28));
      const lbl = document.createElement('span');
      lbl.textContent = `Kiểu ${idx + 1}`;
      btn.appendChild(lbl);
      btn.addEventListener('click', () => {
        chosenHead = hid;
        refreshHairPicker();
      });
      host.appendChild(btn);
    });
  }

  function startPlayLoop() {
    if (previewAnimId) cancelAnimationFrame(previewAnimId);
    document.getElementById('create-screen').classList.add('hidden');
    document.getElementById('game-stage').classList.remove('hidden');

    const canvas = document.getElementById('game-canvas');
    NRO.UI.bindEvents();
    NRO.World.init(canvas);
    NRO.UI.refreshHud();

    // Global keyboard bindings
    window.addEventListener('keydown', (e) => {
      if (document.activeElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) {
        if (e.key === 'Escape') document.activeElement.blur();
        return;
      }
      if (e.key === 'Escape' && NRO.UI.activeModal) {
        NRO.UI.closeModal();
        return;
      }
      if (NRO.UI.activeModal) return;

      NRO.World.keys.add(e.code);

      if (e.code === 'Space') {
        e.preventDefault();
        NRO.World.castSkill();
      } else if (['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'].includes(e.code)) {
        const idx = Number(e.code.replace('Digit', '')) - 1;
        const sid = NRO.State.player.skillBar[idx];
        if (sid != null) {
          NRO.State.player.selectedSkillId = sid;
          NRO.World.castSkill(sid);
          NRO.UI.renderSkillBar();
        }
      } else if (e.code === 'KeyE') {
        NRO.World.interactNearest();
      } else if (e.code === 'KeyF') {
        NRO.Systems.useBean();
      } else if (e.code === 'KeyQ') {
        NRO.State.player.charging = !NRO.State.player.charging;
        NRO.UI.refreshHud();
      } else if (e.code === 'KeyM') {
        NRO.UI.openModal('maps');
      } else if (e.code === 'KeyB') {
        NRO.UI.openModal('bag');
      } else if (e.code === 'KeyK') {
        NRO.UI.openModal('skills');
      } else if (e.code === 'KeyJ') {
        NRO.UI.openModal('tasks');
      } else if (e.code === 'KeyP') {
        NRO.UI.openModal('pet');
      } else if (e.key === 'Enter') {
        e.preventDefault();
        document.getElementById('chat-input')?.focus();
      }
    });

    window.addEventListener('keyup', (e) => {
      NRO.World.keys.delete(e.code);
    });

    canvas.addEventListener('click', (e) => {
      NRO.World.handleCanvasClick(e.clientX, e.clientY);
    });

    const loop = (now) => {
      NRO.World.step(now);
      NRO.World.render();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  async function bootstrap() {
    const bar = document.getElementById('loading-bar');
    const sub = document.getElementById('loading-sub');
    const status = document.getElementById('loading-status');

    try {
      await NRO.Assets.loadAll((pct, msg) => {
        if (bar) bar.style.width = `${pct}%`;
        if (sub) sub.textContent = `${pct}%`;
        if (status && msg) status.textContent = msg;
      });
    } catch (err) {
      if (status) status.textContent = `Lỗi tải tài nguyên: ${err.message}`;
      return;
    }

    document.getElementById('loading-screen').classList.add('hidden');
    document.getElementById('create-screen').classList.remove('hidden');

    // Planet picker
    document.querySelectorAll('.planet-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.planet-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        chosenPlanet = Number(btn.dataset.planet);
        chosenHead = NRO.State.PLANET_STARTERS[chosenPlanet].head;
        refreshHairPicker();
      });
    });

    refreshHairPicker();
    renderCreationPreview();

    const contBtn = document.getElementById('btn-continue-save');
    if (NRO.State.hasSaved()) {
      contBtn.classList.remove('hidden');
      contBtn.addEventListener('click', () => {
        if (NRO.State.load()) startPlayLoop();
      });
    }

    document.getElementById('btn-start-new').addEventListener('click', () => {
      const name = document.getElementById('char-name-input').value;
      NRO.State.createDefault(name, chosenPlanet, chosenHead);
      NRO.State.save();
      startPlayLoop();
    });

    document.getElementById('import-save-start').addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      try {
        NRO.State.importJson(await f.text());
        startPlayLoop();
      } catch (err) {
        alert(err.message);
      }
    });
  }

  window.addEventListener('DOMContentLoaded', bootstrap);
})();
