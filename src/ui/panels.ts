import { colorOf } from '../render/assets';
import { stationTitle } from '../render/stationViews';
import { itemLabel, nameOf, visualOf } from '../sim/items';
import type { ItemInst, SimEvent } from '../sim/state';
import { atCounter } from '../sim/guests';
import { recordScore } from './settings';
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
        `${free ? '' : '<button data-key="q" title="Turn view left">◀ <kbd>(Q)</kbd></button> <button data-key="Tab">View <kbd>(Tab)</kbd></button> <button data-key="e" title="Turn view right"><kbd>(E)</kbd> ▶</button> '}<button data-key="r">Recipes <kbd>(R)</kbd></button> <button class="menu-btn" aria-label="More buttons">☰</button> <span class="more"><button data-key="l">Names <kbd>(L)</kbd></button> <button data-key="m">Sound <kbd>(M)</kbd></button> <button data-key="f">${free ? 'Follow' : 'Free'} <kbd>(F)</kbd></button> <button data-key="p">Pause <kbd>(P)</kbd></button></span>`,
    );
  setHelp(false);
  // Phones: ☰ shows the .more buttons; a click on one of them hides them again.
  help.el.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button');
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
    const body =
      d.day === 0
        ? `<h2>Tutorial</h2><p>Cook one hotdog for one guest.</p>
      <p>The yellow box at the top tells you each step.</p>`
        : `<h2>Day ${d.day}</h2>
      <p>Shift ${Math.round(d.difficulty.shiftSeconds / 60)} min · up to ${d.difficulty.maxGuests} guests at once</p>
      <p>Menu: ${d.menu.map((r) => esc(recipeName(r))).join(', ')}</p>${fresh}`;
    el.innerHTML = `<div class="card">${body}
      <p><button>${d.day === 0 ? 'Start' : 'Start the shift'}</button></p></div>`;
    const start = () => {
      el.remove();
      removeEventListener('keydown', key);
      onStart();
    };
    const key = (e: KeyboardEvent) => {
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
    },
    sync() {
      const s = world.state;
      const left = Math.ceil(world.timeLeft);
      const clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
      hud.set(
        `<b>Day ${world.day.day}</b> · ${s.shiftOver ? 'last guests' : `${clock} left`} · <b>Score ${s.score}</b>` +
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
