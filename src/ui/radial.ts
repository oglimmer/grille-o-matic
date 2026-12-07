import type { World } from '../sim/world';

const GRID_FROM = 8;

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

  const button = (text: string, x: number, y: number, cls: string) => {
    const b = document.createElement('button');
    b.className = cls;
    b.textContent = text;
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
    const grid = opts.length > GRID_FROM;
    const R = grid ? 0 : Math.min(Math.max(115, opts.length * 24), (innerHeight - 100) / 2); // fits small phones
    const rowsBelow = grid ? 50 * Math.ceil(opts.length / 4) : 0;
    const cx = Math.min(
      Math.max(x, R + (grid ? 350 : 110)),
      window.innerWidth - R - (grid ? 350 : 110),
    );
    const cy = Math.min(Math.max(y, R + 40), window.innerHeight - R - rowsBelow - 40);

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
        opts.length === 1 ? x : grid ? cx + ((i % 4) - 1.5) * 175 : cx + R * Math.cos(a),
        opts.length === 1 ? y : grid ? cy + 50 * Math.floor(i / 4) : cy + R * Math.sin(a),
        'radial-opt',
      ).onclick = () => {
        const err = world.enqueue(cmd);
        if (err) onError(err);
        close();
      };
    });
  }

  return { open, close };
}
