(() => {
  'use strict';

  const NRO = (window.NRO = window.NRO || {});

  const Systems = {
    openNpcMenu(npcId) {
      const p = NRO.State.player;
      const npc = NRO.Assets.npcsById.get(npcId) || { id: npcId, name: `NPC #${npcId}`, avatar: 0 };
      const npcShops = NRO.Assets.shopsByNpcId.get(npcId) || [];

      const actions = [];

      // Quy Lão Kame (13)
      if (npcId === 13) {
        actions.push({
          label: p.claimedQuyLaoGold ? 'Đã nhận 2 Tỷ Vàng' : 'Nhận 2 Tỷ Vàng (Quà MAD)',
          primary: !p.claimedQuyLaoGold,
          disabled: p.claimedQuyLaoGold,
          onClick: () => {
            p.claimedQuyLaoGold = true;
            p.gold += 2000000000;
            NRO.State.save();
            NRO.UI.refreshHud();
            NRO.UI.toast('Quy Lão Kame: Ta tặng con 2 Tỷ Vàng để tu luyện!');
            this.openNpcMenu(npcId);
          },
        });
        actions.push({
          label: p.pet.has ? 'Đã có Đệ tử' : 'Nhận Đệ tử miễn phí',
          disabled: p.pet.has,
          onClick: () => {
            this.grantPet(false);
            this.openNpcMenu(npcId);
          },
        });
        actions.push({
          label: 'Mở Thông báo Server',
          onClick: () => NRO.UI.showTextModal('Thông báo Server Arriety / MAD', NRO.Assets.data.notify || 'Chúc anh em chơi game vui vẻ!'),
        });
      }

      // Ông Gôhan (0), Ông Moori (1), Ông Paragus (2)
      if ([0, 1, 2].includes(npcId)) {
        actions.push({
          label: 'Hồi phục HP & KI 100%',
          primary: true,
          onClick: () => {
            p.hp = p.maxHp;
            p.mp = p.maxMp;
            NRO.UI.refreshHud();
            NRO.UI.toast(`${npc.name} đã hồi đầy HP và KI cho bạn!`);
          },
        });
        actions.push({
          label: 'Thu hoạch / Nâng cấp Đậu Thần',
          onClick: () => this.openBeanModal(),
        });
        actions.push({
          label: 'Mở Rương Đồ',
          onClick: () => NRO.UI.openModal('bag', { tab: 'box' }),
        });
      }

      // Bà Hạt Mít (21)
      if (npcId === 21) {
        actions.push({
          label: 'Xưởng Pha Lê / Nâng Cấp / Porata',
          primary: true,
          onClick: () => NRO.UI.openModal('combine'),
        });
        actions.push({
          label: 'Kích hoạt Nội Tại',
          onClick: () => this.openIntrinsicModal(),
        });
      }

      // Thượng Đế (19) -> Vòng quay may mắn
      if (npcId === 19) {
        actions.push({
          label: 'Vòng Quay May Mắn (LuckyRound)',
          primary: true,
          onClick: () => NRO.UI.openModal('lucky'),
        });
      }

      // Trọng Tài / Võ Đài (64 / 23 / 44)
      if ([64, 23, 44].includes(npcId)) {
        actions.push({
          label: 'Vào Võ Đài Sinh Tử',
          primary: true,
          onClick: () => NRO.UI.openModal('arena'),
        });
      }

      // Tàu Vũ Trụ / Du hành (10, 11, 12, 24, 25, 26)
      if ([10, 11, 12, 24, 25, 26].includes(npcId)) {
        [
          { name: 'Trái Đất (Trạm vũ trụ)', id: 24 },
          { name: 'Namếc (Trạm vũ trụ)', id: 25 },
          { name: 'Xayda (Trạm vũ trụ)', id: 26 },
          { name: 'Siêu Thị', id: 84 },
          { name: 'Đảo Kame', id: 5 },
          { name: 'Hành Tinh Bill', id: 154 },
        ].forEach((dest) => {
          actions.push({
            label: `Bay tới ${dest.name}`,
            onClick: () => {
              NRO.UI.closeModal();
              NRO.World.loadMap(dest.id);
            },
          });
        });
      }

      // Shops owned by this NPC
      for (const sh of npcShops) {
        actions.push({
          label: `Cửa hàng: ${sh.tag}`,
          primary: actions.length === 0,
          onClick: () => NRO.UI.openModal('shops', { shopId: sh.id }),
        });
      }

      // Main Task Check-in
      const curTask = this.getCurrentTaskInfo();
      if (curTask && (curTask.sub?.npcId === npcId || curTask.sub?.npcId === -1)) {
        actions.push({
          label: `Nhiệm vụ: ${curTask.main.name}`,
          primary: true,
          onClick: () => {
            this.advanceTaskProgress(1);
            this.openNpcMenu(npcId);
          },
        });
      }

      actions.push({
        label: 'Nhiệm vụ Phụ (Bò Mộng)',
        onClick: () => NRO.UI.openModal('tasks'),
      });

      NRO.UI.showNpcDialog(npc, actions);
    },

    grantPet(isMabu = false) {
      const p = NRO.State.player;
      p.pet.has = true;
      p.pet.isMabu = isMabu;
      p.pet.name = isMabu ? 'Đệ tử Mabư' : 'Đệ tử';
      p.pet.head = isMabu ? 297 : 285;
      p.pet.body = isMabu ? 298 : 286;
      p.pet.leg = isMabu ? 299 : 287;
      p.pet.x = p.x - 40;
      p.pet.y = p.y;
      p.pet.status = 'follow';
      NRO.State.recomputeStats();
      NRO.State.save();
      NRO.UI.toast(`Đã nhận ${p.pet.name}!`);
    },

    useBean() {
      const p = NRO.State.player;
      if (p.beans <= 0) {
        NRO.UI.toast('Hết Đậu Thần! Hãy tới gặp Ông nội hoặc mở Cây Đậu để thu hoạch.');
        return;
      }
      p.beans -= 1;
      const heal = p.beanLevel * 1200 + Math.round(p.maxHp * 0.45);
      p.hp = Math.min(p.maxHp, p.hp + heal);
      p.mp = Math.min(p.maxMp, p.mp + heal);
      p.stamina = p.maxStamina;
      NRO.World.spawnFloatText(p.x, p.y - 54, `+Đậu Lv.${p.beanLevel}`, '#4ade80');
      NRO.State.save();
      NRO.UI.refreshHud();
    },

    openBeanModal() {
      const p = NRO.State.player;
      const cost = p.beanLevel * 200000;
      const cap = 5 + (p.beanLevel - 1) * 2;
      NRO.UI.showActionModal('Cây Đậu Thần', `
        <p>Cấp cây hiện tại: <b>Cấp ${p.beanLevel}</b> (Tối đa ${cap} hạt, hồi +${NRO.State.fmtNum(p.beanLevel * 1200)} HP/KI + 45% bình).</p>
        <p>Đậu đang có: <b>${p.beans}/${cap}</b></p>
      `, [
        {
          label: 'Thu hoạch đầy giỏ ngay',
          primary: true,
          onClick: () => {
            p.beans = cap;
            p.lastBeanHarvest = Date.now();
            NRO.UI.toast(`Đã thu hoạch đủ ${cap} Đậu Thần!`);
            this.openBeanModal();
          },
        },
        {
          label: p.beanLevel >= 10 ? 'Đã đạt cấp tối đa' : `Nâng cấp lên Cấp ${p.beanLevel + 1} (${NRO.State.fmtNum(cost)} Vàng)`,
          disabled: p.beanLevel >= 10 || p.gold < cost,
          onClick: () => {
            p.gold -= cost;
            p.beanLevel += 1;
            p.beans = 5 + (p.beanLevel - 1) * 2;
            NRO.State.save();
            NRO.UI.refreshHud();
            NRO.UI.toast(`Cây Đậu Thần đã lên Cấp ${p.beanLevel}!`);
            this.openBeanModal();
          },
        },
      ]);
    },

    openIntrinsicModal() {
      const p = NRO.State.player;
      const intrs = NRO.Assets.data.intrinsics.filter((i) => i.id > 0 && (i.gender === 3 || i.gender === p.planet));
      const cur = NRO.Assets.data.intrinsics.find((i) => i.id === p.intrinsic?.id);
      const curDesc = cur ? `${cur.name} (+${p.intrinsic.p1}% chỉ số)` : 'Chưa kích hoạt nội tại';
      NRO.UI.showActionModal('Nội Tại Chiến Binh', `
        <p>Nội tại hiện tại: <b>${curDesc}</b></p>
        <p>Quay ngẫu nhiên Nội Tại theo hành tinh (chi phí: <b>5.000.000 Vàng</b> hoặc <b>20 Ngọc xanh</b>).</p>
      `, [
        {
          label: 'Mở Nội Tại (5 Tr Vàng)',
          primary: true,
          disabled: p.gold < 5000000,
          onClick: () => {
            p.gold -= 5000000;
            const pick = intrs[Math.floor(Math.random() * intrs.length)] || NRO.Assets.data.intrinsics[1];
            const p1 = pick.p1[0] + Math.floor(Math.random() * Math.max(1, pick.p1[1] - pick.p1[0] + 1));
            const p2 = pick.p2[0] + Math.floor(Math.random() * Math.max(1, pick.p2[1] - pick.p2[0] + 1));
            p.intrinsic = { id: pick.id, p1, p2 };
            NRO.State.recomputeStats();
            NRO.State.save();
            NRO.UI.refreshHud();
            NRO.UI.toast(`Mở thành công Nội Tại: ${pick.name}!`);
            this.openIntrinsicModal();
          },
        },
      ]);
    },

    buyShopItem(shopId, tabId, itemShopId) {
      const p = NRO.State.player;
      const sh = NRO.Assets.shopsById.get(shopId);
      const tab = sh?.tabs.find((t) => t.id === tabId);
      const entry = tab?.items.find((i) => i.id === itemShopId);
      if (!entry) return;
      const tpl = NRO.Assets.itemsById.get(entry.tempId);
      if (!tpl) return;

      // typeSell: 0=Gold, 1=Gem, 2=Ruby (fallback cost check)
      const cost = Math.max(0, entry.cost || tpl.gold || tpl.gem || 1000);
      const curType = entry.typeSell;
      if (curType === 1) {
        if (p.gem < cost) return NRO.UI.toast(`Cần ${NRO.State.fmtNum(cost)} Ngọc xanh!`);
        p.gem -= cost;
      } else if (curType === 3 || (sh.tag || '').includes('RUBY')) {
        if (p.ruby < cost) return NRO.UI.toast(`Cần ${NRO.State.fmtNum(cost)} Hồng ngọc!`);
        p.ruby -= cost;
      } else {
        if (p.gold < cost) return NRO.UI.toast(`Cần ${NRO.State.fmtNum(cost)} Vàng!`);
        p.gold -= cost;
      }

      // Charm handling (item type 17 or BUA shop)
      if ((sh.tag || '').startsWith('BUA_')) {
        const dur = sh.tag === 'BUA_1M' ? 30 * 86400000 : sh.tag === 'BUA_8H' ? 8 * 3600000 : 3600000;
        p.charms[entry.tempId] = Date.now() + dur;
        NRO.State.recomputeStats();
        NRO.State.save();
        NRO.UI.refreshHud();
        return NRO.UI.toast(`Đã kích hoạt ${tpl.name}!`);
      }

      if (!NRO.State.addItemToBag(entry.tempId, 1, entry.options)) {
        return NRO.UI.toast('Hành trang đầy (60/60)!');
      }
      NRO.State.save();
      NRO.UI.refreshHud();
      NRO.UI.toast(`Đã mua ${tpl.name}!`);
    },

    useOrEquipBagItem(uid) {
      const p = NRO.State.player;
      const item = p.itemsBag.find((x) => x.uid === uid);
      if (!item) return;
      const tpl = NRO.Assets.itemsById.get(item.tempId);
      if (!tpl) return;

      // Thỏi vàng (457) -> Đổi 500 Triệu Vàng
      if (tpl.id === 457) {
        NRO.State.removeItemFromBag(uid, 1);
        p.gold += 500000000;
        NRO.State.save();
        NRO.UI.refreshHud();
        NRO.UI.toast('Đã bán 1 Thỏi vàng nhận 500 Triệu Vàng!');
        NRO.UI.openModal('bag');
        return;
      }

      // Đậu thần
      if (tpl.type === 6) {
        NRO.State.removeItemFromBag(uid, 1);
        p.hp = p.maxHp;
        p.mp = p.maxMp;
        NRO.State.save();
        NRO.UI.refreshHud();
        NRO.UI.toast(`Đã dùng ${tpl.name} hồi đầy HP & KI!`);
        NRO.UI.openModal('bag');
        return;
      }

      // Bông tai Porata (454, 921) -> Equip to slot 7 & allow fusion
      if (tpl.id === 454 || tpl.id === 921) {
        const old = p.itemsBody[7];
        p.itemsBody[7] = { ...item, qty: 1 };
        NRO.State.removeItemFromBag(uid, 1);
        if (old) p.itemsBag.push(old);
        NRO.State.recomputeStats();
        NRO.State.save();
        NRO.UI.refreshHud();
        NRO.UI.toast(`Đã đeo ${tpl.name}! Có thể Hợp thể ở mục Đệ tử.`);
        NRO.UI.openModal('bag');
        return;
      }

      // Equipment slots: 0=Áo, 1=Quần, 2=Găng, 3=Giày, 4=Rađa, 5=Cải trang, 6=Giáp, 8=Cờ
      let slotIdx = -1;
      if ([0, 1, 2, 3, 4].includes(tpl.type)) slotIdx = tpl.type;
      else if (tpl.type === 5) slotIdx = 5;
      else if (tpl.type === 32) slotIdx = 6;
      else if (tpl.type === 11 || tpl.type === 72 || tpl.type === 21) slotIdx = 8;

      if (slotIdx !== -1) {
        if (tpl.gender !== 3 && tpl.gender !== p.planet && slotIdx < 5) {
          NRO.UI.toast('Trang bị này không đúng hành tinh của bạn!');
          return;
        }
        const prev = p.itemsBody[slotIdx];
        p.itemsBody[slotIdx] = { ...item, qty: 1 };
        NRO.State.removeItemFromBag(uid, 1);
        if (prev) p.itemsBag.push(prev);
        NRO.State.recomputeStats();
        NRO.State.save();
        NRO.UI.refreshHud();
        NRO.UI.toast(`Đã trang bị ${tpl.name}!`);
        NRO.UI.openModal('bag');
        return;
      }

      // Sách kỹ năng / Skill book
      if (tpl.type === 7) {
        NRO.State.removeItemFromBag(uid, 1);
        const clsSkills = NRO.Assets.data.skills[String(p.planet)] || [];
        const target = p.skills.find((s) => s.point === 0) || p.skills[0];
        if (target) {
          target.point = Math.min(7, target.point + 1);
          const skTpl = clsSkills.find((x) => x.id === target.id);
          NRO.UI.toast(`Đã học / tăng cấp kỹ năng ${skTpl?.name || ''} lên Lv.${target.point}!`);
        }
        NRO.State.save();
        NRO.UI.refreshHud();
        NRO.UI.openModal('bag');
        return;
      }

      // Ngọc Rồng 1-7 sao (14..20)
      if (tpl.id >= 14 && tpl.id <= 20) {
        if (this.hasAll7DragonBalls()) {
          this.openDragonWishes();
        } else {
          NRO.UI.toast('Cần đủ 7 viên Ngọc Rồng từ 1 sao đến 7 sao để gọi Rồng Thần!');
        }
        return;
      }

      NRO.UI.toast(`${tpl.name}: ${tpl.desc || 'Vật phẩm sưu tầm / nguyên liệu.'}`);
    },

    hasAll7DragonBalls() {
      for (let id = 14; id <= 20; id++) {
        if (NRO.State.countItemInBag(id) < 1) return false;
      }
      return true;
    },

    openDragonWishes() {
      if (!this.hasAll7DragonBalls()) {
        return NRO.UI.toast('Bạn chưa đủ 7 viên Ngọc Rồng (1★ → 7★) trong hành trang!');
      }
      NRO.World.shenronUntil = Date.now() + 20000;
      const p = NRO.State.player;
      const consumeBalls = () => {
        for (let id = 14; id <= 20; id++) NRO.State.consumeItemTempId(id, 1);
      };
      NRO.UI.showActionModal('Triệu Hồi Rồng Thần', `
        <p><b>Rồng Thần:</b> Ta là Rồng Thần đây! Ngươi đã thu thập đủ 7 viên Ngọc Rồng, hãy nói ra điều ước của ngươi!</p>
      `, [
        {
          label: 'Ước giàu sang (+500 Triệu Vàng)',
          primary: true,
          onClick: () => {
            consumeBalls();
            p.gold += 500000000;
            NRO.State.save();
            NRO.UI.refreshHud();
            NRO.UI.closeModal();
            NRO.UI.toast('Rồng Thần: Điều ước của ngươi đã thành hiện thực (+500 Tr Vàng)!');
          },
        },
        {
          label: 'Ước +1.000 Ngọc xanh & +200 Hồng ngọc',
          onClick: () => {
            consumeBalls();
            p.gem += 1000;
            p.ruby += 200;
            NRO.State.save();
            NRO.UI.refreshHud();
            NRO.UI.closeModal();
            NRO.UI.toast('Rồng Thần đã ban cho bạn +1.000 Ngọc xanh & +200 Hồng ngọc!');
          },
        },
        {
          label: 'Ước tăng +50.000.000 Sức mạnh & Tiềm năng',
          onClick: () => {
            consumeBalls();
            p.power += 50000000;
            p.tiemNang += 50000000;
            NRO.State.save();
            NRO.UI.refreshHud();
            NRO.UI.closeModal();
            NRO.UI.toast('Sức mạnh tăng vọt +50.000.000!');
          },
        },
        {
          label: 'Ước trang bị Thần Linh (theo hành tinh)',
          onClick: () => {
            consumeBalls();
            const godItems = p.planet === 0 ? [555, 556, 562, 563] : p.planet === 1 ? [557, 558, 564, 565] : [559, 560, 566, 567];
            const pickId = godItems[Math.floor(Math.random() * godItems.length)];
            NRO.State.addItemToBag(pickId, 1, [[0, 6500], [50, 15], [77, 18]]);
            NRO.State.save();
            NRO.UI.refreshHud();
            NRO.UI.closeModal();
            NRO.UI.toast(`Nhận được ${NRO.Assets.itemsById.get(pickId)?.name || 'Trang bị Thần Linh'}!`);
          },
        },
      ]);
    },

    getCurrentTaskInfo() {
      const p = NRO.State.player;
      const tasks = NRO.Assets.data.tasksMain;
      const main = tasks[p.mainTaskIdx] || tasks[tasks.length - 1];
      if (!main) return null;
      const sub = main.subs[p.subTaskIdx] || main.subs[0];
      return { main, sub };
    },

    advanceTaskProgress(inc = 1) {
      const p = NRO.State.player;
      const info = this.getCurrentTaskInfo();
      if (!info || !info.sub) return;
      p.subTaskCount += inc;
      if (p.subTaskCount >= Math.max(1, info.sub.maxCount || 1)) {
        p.subTaskCount = 0;
        p.subTaskIdx += 1;
        NRO.State.gainPowerAndTN(2500);
        p.gold += 25000;
        if (p.subTaskIdx >= info.main.subs.length) {
          p.subTaskIdx = 0;
          p.mainTaskIdx = Math.min(NRO.Assets.data.tasksMain.length - 1, p.mainTaskIdx + 1);
          p.gem += 25;
          NRO.UI.toast(`Hoàn thành nhiệm vụ "${info.main.name}"! (+25 Ngọc xanh)`);
        } else {
          NRO.UI.toast(`Xong bước: ${info.sub.name}!`);
        }
        NRO.State.save();
      }
      NRO.UI.refreshHud();
    },

    onEnterMap(mapId) {
      const info = this.getCurrentTaskInfo();
      if (info?.sub && info.sub.map === mapId) {
        this.advanceTaskProgress(1);
      }
    },

    onMobKilled(mobId, mobName) {
      const p = NRO.State.player;
      const info = this.getCurrentTaskInfo();
      if (info?.sub && (info.sub.name.toLowerCase().includes('tiêu diệt') || info.sub.name.toLowerCase().includes('đánh'))) {
        this.advanceTaskProgress(1);
      }
      if (p.sideTask) {
        p.sideTask.count += 1;
        if (p.sideTask.count >= p.sideTask.target) {
          const rewardGem = 15 * (p.sideTask.level + 1);
          p.gem += rewardGem;
          p.gold += 500000 * (p.sideTask.level + 1);
          NRO.UI.toast(`Hoàn thành Nhiệm vụ Bò Mộng! Nhận +${rewardGem} Ngọc xanh.`);
          p.sideTask = null;
        }
      }
    },

    onBossKilled(bossName) {
      const info = this.getCurrentTaskInfo();
      if (info?.sub && info.sub.name.toLowerCase().includes('boss')) {
        this.advanceTaskProgress(1);
      }
    },

    handleChatOrCommand(raw) {
      const text = (raw || '').trim();
      if (!text) return;
      const lower = text.toLowerCase();
      const p = NRO.State.player;

      if (lower === 'mad') {
        NRO.UI.openModal('admin');
        return;
      }
      if (lower === 'boss' || lower === 'a') {
        NRO.UI.openModal('bosses');
        return;
      }
      if (lower.startsWith('m ')) {
        const id = parseInt(lower.slice(2).trim(), 10);
        if (!Number.isNaN(id) && NRO.Assets.mapsById.has(id)) {
          NRO.World.loadMap(id);
        } else {
          NRO.UI.toast('Không tìm thấy Map ID này!');
        }
        return;
      }
      if (lower.startsWith('i ')) {
        const id = parseInt(lower.slice(2).trim(), 10);
        const it = NRO.Assets.itemsById.get(id);
        if (it) {
          NRO.State.addItemToBag(id, 1);
          NRO.State.save();
          NRO.UI.toast(`GET [${it.name}] SUCCESS!`);
        } else {
          NRO.UI.toast('Item ID không tồn tại!');
        }
        return;
      }
      if (lower.startsWith('upp ') || lower.startsWith('up ')) {
        const num = parseInt(lower.replace(/^upp?\s+/, ''), 10);
        if (!Number.isNaN(num) && num > 0) {
          p.power += num;
          p.tiemNang += num;
          NRO.State.save();
          NRO.UI.refreshHud();
          NRO.UI.toast(`Đã cộng +${NRO.State.fmtNum(num)} Sức mạnh & Tiềm năng!`);
        }
        return;
      }
      if (lower === 'di theo' || lower === 'follow') {
        p.pet.status = 'follow';
        p.pet.fused = false;
        NRO.State.recomputeStats();
        return NRO.UI.toast('Đệ tử: Con sẽ đi theo sư phụ!');
      }
      if (lower === 'bao ve' || lower === 'protect') {
        p.pet.status = 'protect';
        p.pet.fused = false;
        NRO.State.recomputeStats();
        return NRO.UI.toast('Đệ tử: Con sẽ bảo vệ sư phụ!');
      }
      if (lower === 'tan cong' || lower === 'attack') {
        p.pet.status = 'attack';
        p.pet.fused = false;
        NRO.State.recomputeStats();
        return NRO.UI.toast('Đệ tử: Con sẽ tấn công quái xung quanh!');
      }
      if (lower === 've nha' || lower === 'go home') {
        p.pet.status = 'home';
        p.pet.fused = false;
        NRO.State.recomputeStats();
        return NRO.UI.toast('Đệ tử đã về nhà nghỉ ngơi.');
      }
      if (lower === 'bien hinh') {
        if (!p.pet.has) return NRO.UI.toast('Bạn chưa có Đệ tử!');
        if (!p.itemsBody[7]) return NRO.UI.toast('Cần đeo Bông tai Porata (ID 454/921) để Hợp thể!');
        p.pet.fused = !p.pet.fused;
        NRO.State.recomputeStats();
        NRO.UI.refreshHud();
        return NRO.UI.toast(p.pet.fused ? 'Hợp thể Porata thành công!' : 'Đã tách hợp thể!');
      }
      if (lower.startsWith('ten con la ')) {
        if (p.pet.has) {
          p.pet.name = text.slice(11).trim().slice(0, 14) || 'Đệ tử';
          NRO.State.save();
          NRO.UI.toast(`Đã đổi tên đệ tử thành ${p.pet.name}!`);
        }
        return;
      }

      // Normal speech bubble above player head
      NRO.World.speechText = text;
      NRO.World.speechUntil = performance.now() + 4000;
    },
  };

  NRO.Systems = Systems;
})();
