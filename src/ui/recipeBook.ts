import { nameOf, prepSteps } from '../sim/items';
import type { World } from '../sim/world';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const WHERE: Record<string, string> = { pan: 'pan', pot: 'pot', oven: 'oven', fryer: 'fryer' };

/** Recipe book: today's dishes, each part with its prep steps. The game waits while it is open. */
export function createRecipeBook(world: World) {
  const el = document.createElement('div');
  el.id = 'book';
  el.addEventListener('click', (e) => e.target === el && close());

  const part = (item: string, state: string | undefined, n: number) => {
    const db = world.db;
    const def = db.item.get(item);
    const count = n > 1 ? `${n}× ` : '';
    let how: string;
    if (def && db.station.get(def.source)?.type === 'sauce') {
      // One item per dispenser and sauce set.
      const same = db.content.items.filter((i) => i.source === def.source);
      how = `sauce dispenser ${def.source.replace('sauce_', '')}, set ${same.indexOf(def) + 1}`;
    } else {
      const steps = prepSteps(db, item, state ?? def?.initial ?? '');
      how = steps.length
        ? steps
            .map((s) =>
              WHERE[s.station] ? `${s.state} <i>(${WHERE[s.station]} ${s.time} s)</i>` : s.state,
            )
            .join(' → ')
        : 'ready to use';
    }
    return `<li><b>${count}${esc(nameOf(db, item))}</b>: ${how}</li>`;
  };

  const render = () => {
    const dishes = world.day.menu
      .map((id) => world.db.recipe.get(id))
      .filter((r) => r && r.kind === 'dish');
    const cards = dishes.map((r) => {
      const seen = new Map<string, { state?: string; n: number }>();
      for (const t of r!.tray) {
        const k = `${t.item}:${t.state ?? ''}`;
        const e = seen.get(k);
        if (e) e.n++;
        else seen.set(k, { state: t.state, n: 1 });
      }
      const parts = [...seen].map(([k, v]) => part(k.split(':')[0]!, v.state, v.n)).join('');
      return `<section><h3>${esc(r!.name)}</h3><ul>${parts}</ul></section>`;
    });
    el.innerHTML = `<div class="card"><h2>Recipe book</h2>
      <p class="hint">Today's dishes. Drinks: take a glass at the tray dispenser, fill it at the soda.
      The game waits while the book is open. Press <b>R</b> or <b>Esc</b> to close.</p>
      <div class="dishes">${cards.join('')}</div></div>`;
  };

  function open() {
    render();
    document.body.append(el);
  }
  function close() {
    el.remove();
  }
  const isOpen = () => el.isConnected;
  const toggle = () => (isOpen() ? close() : open());

  addEventListener('keydown', (e) => {
    if (e.key === 'r' || e.key === 'R') toggle();
    else if (e.key === 'Escape' && isOpen()) {
      close();
      e.stopImmediatePropagation(); // Esc closes the book only; it does not also pause
    }
  });

  return { toggle, isOpen };
}
