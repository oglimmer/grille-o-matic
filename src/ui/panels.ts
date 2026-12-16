import { colorOf } from '../render/assets';
import { stationTitle } from '../render/stationViews';
import { itemLabel, nameOf, visualOf } from '../sim/items';
import type { ItemInst, ServeResult, SimEvent } from '../sim/state';
import { atCounter } from '../sim/guests';
import { howTo } from './recipeBook';
import { clock, loadBestTimes, recordScore, recordTime } from './settings';
import type { World } from '../sim/world';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

function panel(id: string) {
  const el = document.createElement('div');
  el.id = id;
  document.body.append(el);
  let last = '';
  return {
    el,
    set(html: string) {
      if (html !== last) el.innerHTML = last = html;
    },
  };
}

/** HUD, orders sidebar, robot inventory, command queue strip, toasts, end-of-shift summary. */
export function createPanels(world: World) {
  const hud = panel('hud');
  const orders = panel('orders');
  const inv = panel('inventory');
  const queue = panel('queue');
  const toasts = panel('toasts');
  const help = panel('help');
  const setHelp = (free: boolean) =>
    help.set(
      (free
        ? '<span class="tip">Click the floor to drive · drag: turn · wheel: zoom · right drag: move camera · </span>'
        : '<span class="tip">Click a station to give the robot a command · </span>') +
        // Each button sends its key, so touch screens can do all the keyboard does.
        `${free ? '' : '<button data-key="q" title="Turn view left">◀ <kbd>(Q)</kbd></button> <button data-key="Tab">View <kbd>(Tab)</kbd></button> <button data-key="e" title="Turn view right"><kbd>(E)</kbd> ▶</button> '}<button data-key="r">Recipes <kbd>(R)</kbd></button> <button class="menu-btn" aria-label="More buttons">☰</button> <span class="more"><button data-key="l">Names <kbd>(L)</kbd></button> <button data-key="m">Sound <kbd>(M)</kbd></button> <button data-key="f">${free ? 'Follow' : 'Free'} <kbd>(F)</kbd></button> <button data-key="p">Pause <kbd>(P)</kbd></button>${document.fullscreenEnabled ? ' <button class="fs-btn">Full screen</button>' : ''}</span>`,
    );
  setHelp(false);
  // Phones: ☰ shows the .more buttons; a click on one of them hides them again.
  help.el.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button');
    // Browser fullscreen API: iPad Safari has it since iPadOS 16.4; iPhone Safari does not, so the button stays hidden there.
    if (b?.classList.contains('fs-btn'))
      void (document.fullscreenElement
        ? document.exitFullscreen()
        : document.documentElement.requestFullscreen());
    if (b)
      help.el.classList.toggle(
        'open',
        b.classList.contains('menu-btn') && !help.el.classList.contains('open'),
      );
  });

  // pointerdown, not click: the strip re-renders while the robot works.
  queue.el.addEventListener('pointerdown', (e) => {
    const i = (e.target as HTMLElement).closest<HTMLElement>('[data-cancel]')?.dataset.cancel;
    if (i !== undefined) world.cancel(Number(i));
  });

  // Click an item in the mini fridge: the robot moves it onto the tray (no driving).
  inv.el.addEventListener('pointerdown', (e) => {
    const uid = (e.target as HTMLElement).closest<HTMLElement>('[data-move]')?.dataset.move;
    const it = world.state.robot.fridge.find((i) => String(i.uid) === uid);
    if (!it) return;
    const cmd = {
      action: 'move' as const,
      station: '',
      uid: it.uid,
      label: `Move ${itemLabel(world.db, it)} to tray`,
    };
    const err = world.check(cmd) ?? world.enqueue(cmd);
    if (err) toast(`Can't: ${cmd.label} (${err})`, 'bad');
  });

  const chip = (it: ItemInst, move = false) =>
    `<span class="chip${move ? ' movable' : ''}"${move ? ` data-move="${it.uid}" title="Move to tray"` : ''}><i style="background:${colorOf(visualOf(world.db, it))}"></i>${esc(itemLabel(world.db, it))}</span>`;
  const recipeName = (id: string) => world.db.recipe.get(id)?.name ?? id;

  function toast(text: string, kind = '') {
    const t = document.createElement('div');
    t.className = `toast ${kind}`;
    t.textContent = text;
    toasts.el.append(t);
    setTimeout(() => t.remove(), 3500);
  }

  /** Day intro card; the game waits until the player starts (button, Enter or Space). */
  function intro(onStart: () => void) {
    const d = world.day;
    const el = document.createElement('div');
    el.id = 'summary';
    const fresh = d.newToday.length
      ? `<p class="new">New today: <b>${d.newToday.map((r) => esc(recipeName(r))).join(', ')}</b></p>`
      : '';
    const body = d.training
      ? `<h2>Training</h2><p>Cook <b>${esc(recipeName(d.training))}</b>. No guests, no hurry: the clock only measures you.</p>
      <p>Serve it at the delivery counter. Press <b>R</b> for the recipe book.</p>`
      : d.day === 0
        ? `<h2>Tutorial</h2><p>Cook one hotdog for one guest.</p>
      <p>The yellow box at the top tells you each step.</p>`
        : `<h2>Day ${d.day}</h2>
      <p>Shift ${Math.round(d.difficulty.shiftSeconds / 60)} min · up to ${d.difficulty.maxGuests} guests at once</p>
      <p>Menu: ${d.menu.map((r) => esc(recipeName(r))).join(', ')}</p>${fresh}`;
    el.innerHTML = `<div class="card">${body}
      <p><button>${d.day === 0 || d.training ? 'Start' : 'Start the shift'}</button></p></div>`;
    const start = () => {
      el.remove();
      removeEventListener('keydown', key);
      onStart();
    };
    const key = (e: KeyboardEvent) => {
      // The card was cleared without starting (the player went elsewhere): stop listening.
      if (!el.isConnected) return removeEventListener('keydown', key);
      if (e.key === 'Enter' || e.key === ' ') start();
    };
    el.querySelector('button')!.addEventListener('click', start);
    addEventListener('keydown', key);
    document.body.append(el);
  }

  function summary() {
    const s = world.state;
    const el = document.createElement('div');
    el.id = 'summary';
    const best = recordScore(world.day.day, s.score);
    el.innerHTML = `<div class="card"><h2>Day ${world.day.day} done</h2>
      <p class="big">Score ${s.score}${best ? ' <span class="new">New best!</span>' : ''}</p>
      <p>Served ${s.stats.served} · Tips ${s.stats.tips} · Lost ${s.stats.lost} · Burnt ${s.stats.burnt} · Wasted ${s.stats.wasted}</p>
      <p><a href="?day=${world.day.day}">Play again</a> <a href="?day=${world.day.day + 1}">Next day</a> <a href="./">Menu</a></p></div>`;
    document.body.append(el);
  }

  /** Training result: time, pay, mistakes; then same dish, another dish or the menu. */
  function trainingSummary(r: ServeResult, time: number) {
    const d = world.day;
    const id = d.training!;
    const s = world.state;
    const clean = r.penalty === 0 && r.missing.length === 0;
    const before = loadBestTimes()[id];
    const best = clean && recordTime(id, time);
    const price = world.db.recipe.get(id)?.price ?? 0;
    const mistakes = [
      ...(r.missing.length
        ? [`Missing: ${(s.training?.missing ?? r.missing).map(esc).join(', ')}`]
        : []),
      ...(r.wrong.length ? [`Not in the recipe: ${r.wrong.map(esc).join(', ')}`] : []),
      ...(r.stale ? [`Went cold: ${r.stale}`] : []),
    ];
    const el = document.createElement('div');
    el.id = 'summary';
    el.innerHTML = `<div class="card"><h2>${esc(recipeName(id))}</h2>
      <p class="big">${clock(time)}${best ? ' <span class="new">New best time!</span>' : ''}</p>
      ${before !== undefined && !best ? `<p>Best time ${clock(before)}</p>` : ''}
      <p>${clean ? 'Perfect dish' : 'Mistakes'} · Pay ${r.pay} of ${price}${r.penalty ? ` · −${r.penalty}` : ''}</p>
      ${mistakes.map((m) => `<p class="bad">${m}</p>`).join('')}
      <p>Burnt ${s.stats.burnt} · Thrown away ${s.stats.wasted}</p>
      <p><a href="?day=${d.day}&train=${id}">Same again</a> <a href="?training=${d.day}">Another dish</a> <a href="./">Menu</a></p></div>`;
    document.body.append(el);
  }

  return {
    toast,
    intro,
    setFree: setHelp,
    onEvent(e: SimEvent) {
      if (e.type === 'commandFailed')
        toast(`Can't: ${e.cmd.label ?? e.cmd.action} (${e.reason})`, 'bad');
      else if (e.type === 'itemStateChanged') {
        const what = `${nameOf(world.db, e.item.id)} is ${e.item.state}`;
        toast(`${what} (${stationTitle(e.station)})`, e.item.state === 'burnt' ? 'bad' : '');
      } else if (e.type === 'orderPlaced') toast(`Guest #${e.guest.id} ordered`);
      else if (e.type === 'guestLeft') toast(`Guest #${e.guest.id} gave up and left`, 'bad');
      else if (e.type === 'orderServed') {
        const r = e.result;
        const bits = [`pay ${r.pay}`, `tip ${r.tip}`];
        if (r.penalty) bits.push(`mistakes −${r.penalty}`);
        if (r.missing.length) bits.push(`missing: ${r.missing.join(', ')}`);
        if (r.wrong.length) bits.push(`not ordered: ${r.wrong.join(', ')}`);
        toast(
          `Guest #${e.guest.id}: +${r.total} (${bits.join(' · ')})`,
          r.penalty ? 'bad' : 'good',
        );
      } else if (e.type === 'shiftOver') toast('Shift is over: serve the last guests', 'good');
      else if (e.type === 'shiftEnded') summary();
      else if (e.type === 'trainingDone') trainingSummary(e.result, e.time);
    },
    sync() {
      const s = world.state;
      const train = world.day.training;
      if (train) {
        hud.set(
          `<b>Training</b> · ${esc(recipeName(train))} · ${clock(s.training?.time ?? s.time)} · Burnt ${s.stats.burnt}`,
        );
        // Every part with all its prep steps (as in the recipe book); ticked once it is on the tray.
        const pool = [...(s.robot.tray?.stack ?? [])];
        const parts = world.db.recipe.get(train)!.tray.map((t) => {
          const i = pool.findIndex((it) => it.id === t.item && (!t.state || it.state === t.state));
          const done = i >= 0;
          if (done) pool.splice(i, 1);
          return `<li${done ? ' class="done"' : ''}><b>${done ? '✓ ' : ''}${esc(nameOf(world.db, t.item))}</b>: ${howTo(world.db, t.item, t.state, false)}</li>`;
        });
        orders.el.classList.add('training');
        orders.set(
          `<h3>Training</h3><div class="order"><div class="order-head">${esc(recipeName(train))}</div>
            <ul>${parts.join('')}</ul></div><p class="muted">Serve at the delivery counter</p>`,
        );
      } else {
        orders.el.classList.remove('training');
        const left = Math.ceil(world.timeLeft);
        const time = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
        hud.set(
          `<b>Day ${world.day.day}</b> · ${s.shiftOver ? 'last guests' : `${time} left`} · <b>Score ${s.score}</b>` +
            ` · Served ${s.stats.served} · Lost ${s.stats.lost} · Burnt ${s.stats.burnt}`,
        );

        orders.set(
          '<h3>Orders</h3>' +
            (s.guests
              .filter(atCounter)
              .map((g) => {
                const k = g.patience / g.patienceMax;
                const lines = g.order.dishes.map(
                  (d) =>
                    `<li>${esc(recipeName(d.recipe))}${d.extras.length ? ` <small>+ ${d.extras.map((x) => nameOf(world.db, x)).join(', ')}</small>` : ''}</li>`,
                );
                if (g.order.drink) lines.push(`<li>${esc(recipeName(g.order.drink))}</li>`);
                const status = g.phase === 'arriving' ? ' <small>(coming)</small>' : '';
                return `<div class="order"><div class="order-head">Guest #${g.id}${status}</div>
                  <div class="bar ${k < 0.3 ? 'low' : ''}"><i style="width:${k * 100}%"></i></div>
                  <ul>${lines.join('')}</ul></div>`;
              })
              .join('') || '<p class="muted">No guests yet</p>'),
        );
      }

      const r = s.robot;
      const tray = r.tray
        ? `<div><b>Tray</b> ${r.tray.stack.map((it) => chip(it)).join('') || '<span class="muted">empty</span>'}</div>
           <div><b>Glass</b> ${chip(r.tray.glass)}</div>`
        : '<div><b>Tray</b> <span class="muted">none: take one at the tray dispenser</span></div>';
      inv.set(
        `${tray}<div><b>Mini fridge ${r.fridge.length}/${world.db.content.robot.miniFridgeSize}</b> <small class="muted">click to move to tray</small> ${r.fridge.map((it) => chip(it, true)).join('')}</div>`,
      );

      const cur = r.current;
      const curHtml = cur
        ? `<span class="cmd running"><i style="width:${cur.phase === 'act' ? (cur.t / cur.duration) * 100 : 0}%"></i>${esc(cur.cmd.label ?? cur.cmd.action)}<small>${cur.phase === 'walk' ? ' (driving)' : ''}</small></span>`
        : '<span class="muted">Robot is idle</span>';
      queue.set(
        curHtml +
          r.queue
            .map(
              (c, i) =>
                `<span class="cmd">${esc(c.label ?? c.action)}<button data-cancel="${i}" title="Cancel">×</button></span>`,
            )
            .join(''),
      );
    },
  };
}
