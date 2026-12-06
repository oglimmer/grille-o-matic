import { stationTitle } from '../render/stationViews';
import type { World } from '../sim/world';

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
    const R = Math.max(115, opts.length * 24);
    const cx = Math.min(Math.max(x, R + 110), window.innerWidth - R - 110);
    const cy = Math.min(Math.max(y, R + 40), window.innerHeight - R - 40);

    button(stationTitle(stationId), cx, cy, 'radial-center').onclick = close;
    if (!opts.length) {
      const why = world.queueFull() ? 'Queue is full' : 'Nothing to do here now';
      button(why, cx, cy + 46, 'radial-note').onclick = close;
      return;
    }
    opts.forEach((cmd, i) => {
      const a = -Math.PI / 2 + (i * 2 * Math.PI) / opts.length;
      button(
        cmd.label ?? cmd.action,
        cx + R * Math.cos(a),
        cy + R * Math.sin(a),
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
