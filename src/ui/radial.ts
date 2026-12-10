import type { World } from '../sim/world';

const GRID_FROM = 8;

/** Item id → icon url (assets/icons/<item id>.webp). Items without an icon show text only. */
const icons = Object.fromEntries(
  Object.entries(
    import.meta.glob<string>('/assets/icons/*.webp', {
      eager: true,
      query: '?url',
      import: 'default',
    }),
  ).map(([path, url]) => [path.slice('/assets/icons/'.length, -'.webp'.length), url]),
);

/** Round action menu at the click point. Lists only the commands that are possible. */
export function createRadial(world: World, onError: (msg: string) => void) {
  const el = document.createElement('div');
  el.id = 'radial';
  el.hidden = true;
  document.body.append(el);

  const close = () => {
    el.hidden = true;
    el.replaceChildren();
  };
  el.addEventListener('click', (e) => e.target === el && close());
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || el.hidden) return;
    close();
    e.stopImmediatePropagation(); // Esc closes the menu only; it does not also pause (main.ts)
  });

  const button = (text: string, x: number, y: number, cls: string, icon?: string) => {
    const b = document.createElement('button');
    b.className = cls;
    b.textContent = text;
    if (icon) b.prepend(Object.assign(document.createElement('img'), { src: icon, alt: '' }));
    b.style.left = `${x}px`;
    b.style.top = `${y}px`;
    el.append(b);
    return b;
  };

  function open(stationId: string, x: number, y: number) {
    close();
    el.hidden = false;
    const opts = world.options(stationId);
    // Long lists (fridge, pantry) as a grid of 4 columns from the click point down, like shelves.
    // Upright phones have no room for a circle or 4 columns: always a grid, of 2 columns.
    const narrow = innerWidth < 500;
    const cols = narrow ? 2 : 4;
    const grid = narrow || opts.length > GRID_FROM;
    const R = grid ? 0 : Math.min(Math.max(115, opts.length * 24), (innerHeight - 100) / 2); // fits small phones
    const rowsBelow = grid ? 50 * Math.ceil(opts.length / cols) : 0;
    const fit = (v: number, half: number) => Math.min(Math.max(v, half), innerWidth - half);
    const cx = fit(x, grid ? cols * 87.5 : R + 110);
    const cy = Math.min(Math.max(y, R + 40), window.innerHeight - R - rowsBelow - 40);
    x = fit(x, 100); // one button under the pointer stays on the screen

    // No station name in the middle; one choice or a note goes right under the pointer.
    if (!opts.length) {
      const why = world.queueFull() ? 'Queue is full' : 'Nothing to do here now';
      button(why, x, y, 'radial-note').onclick = close;
      return;
    }
    opts.forEach((cmd, i) => {
      const a = -Math.PI / 2 + (i * 2 * Math.PI) / opts.length;
      button(
        cmd.label ?? cmd.action,
        opts.length === 1
          ? x
          : grid
            ? cx + ((i % cols) - (cols - 1) / 2) * 175
            : cx + R * Math.cos(a),
        opts.length === 1 ? y : grid ? cy + 50 * Math.floor(i / cols) : cy + R * Math.sin(a),
        'radial-opt',
        cmd.item && icons[cmd.item],
      ).onclick = () => {
        const err = world.enqueue(cmd);
        if (err) onError(err);
        close();
      };
    });
  }

  return { open, close };
}
