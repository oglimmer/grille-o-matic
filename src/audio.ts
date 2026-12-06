// Game sounds (PLAN M4), made with Web Audio: no sound files to source or license.
// Loops: sizzle (pans), fryer. One-shots: chop, door, dispenser, clack (every other action), bell (new order),
// ding (food ready), alarm (food burnt), plus the music file. The browser only allows sound after a click; M mutes.
import musicUrl from '../assets/music/theme.m4a?url';
import type { Db } from './sim/items';
import type { SimEvent, State } from './sim/state';

export function createAudio(db: Db) {
  let ctx: AudioContext | null = null;
  let master: GainNode;
  let noise: AudioBuffer;
  let sizzle: GainNode;
  let fryer: GainNode;
  let muted = false;
  let volume = 0.5;

  function start() {
    if (ctx) return;
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : volume;
    master.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    sizzle = loop('highpass', 3000, 1);
    fryer = loop('bandpass', 700, 3);
    void music(ctx);
  }

  /** Background music (Oli's track), looped under the game sounds; fetched after the first click. */
  async function music(c: AudioContext) {
    try {
      const buf = await c.decodeAudioData(await (await fetch(musicUrl)).arrayBuffer());
      const src = c.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const g = c.createGain();
      g.gain.value = 0.35; // the track is loud (-19.6 LUFS): keep it under the kitchen sounds
      src.connect(g).connect(master);
      src.start();
    } catch (e) {
      console.warn('music failed', e); // the game works without it
    }
  }
  addEventListener('pointerdown', start);
  addEventListener('keydown', (e) => {
    start();
    if (e.key !== 'm' && e.key !== 'M') return;
    muted = !muted;
    master.gain.value = muted ? 0 : volume;
  });

  /** Filtered noise that plays forever; its gain node is turned up while a station needs it. */
  function loop(type: BiquadFilterType, freq: number, q: number) {
    const src = ctx!.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    const f = ctx!.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx!.createGain();
    g.gain.value = 0;
    src.connect(f).connect(g).connect(master);
    src.start();
    return g;
  }

  function burst(freq: number, dur: number, vol: number, type: BiquadFilterType = 'bandpass') {
    if (!ctx) return;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = ctx.createGain();
    const t = ctx.currentTime;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(master);
    src.start(t, Math.random(), dur);
  }

  function tone(freq: number, at: number, dur: number, vol: number, type: OscillatorType = 'sine') {
    if (!ctx) return;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    const g = ctx.createGain();
    const t = ctx.currentTime + at;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(master);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  const sounds = {
    chop: () => burst(2500, 0.06, 0.6),
    clack: () => burst(900, 0.08, 0.4), // any other action: grab, place, serve
    door: () => {
      burst(180, 0.25, 0.8, 'lowpass');
      tone(90, 0, 0.2, 0.3);
    },
    dispenser: () => burst(1500, 0.35, 0.35),
    bell: () => {
      tone(1320, 0, 0.6, 0.25);
      tone(1760, 0.12, 0.8, 0.2);
    },
    ding: () => tone(1050, 0, 0.5, 0.25, 'triangle'),
    alarm: () => [0, 0.18, 0.36].forEach((at) => tone(880, at, 0.12, 0.12, 'square')),
  };

  let lastAct: object | null = null;
  let nextChop = 0;

  return {
    /** 0..1, from the settings. */
    setVolume(v: number) {
      volume = v;
      if (ctx) master.gain.value = muted ? 0 : volume;
    },
    onEvent(e: SimEvent) {
      if (e.type === 'orderPlaced') sounds.bell();
      else if (e.type === 'itemStateChanged')
        (e.item.state === 'burnt' ? sounds.alarm : sounds.ding)();
    },
    sync(s: State, dt: number) {
      if (!ctx) return;
      let pans = 0;
      let fryers = 0;
      for (const st of db.content.stations) {
        const n = s.stations[st.id]?.length ?? 0;
        if (n && st.type === 'pan') pans++;
        if (n && st.type === 'fryer') fryers++;
      }
      const t = ctx.currentTime;
      sizzle.gain.setTargetAtTime(Math.min(1, pans) * 0.12 + pans * 0.03, t, 0.2);
      fryer.gain.setTargetAtTime(Math.min(1, fryers) * 0.25 + fryers * 0.05, t, 0.2);

      // One-shots at the start of the robot's work at a station, chops while it cuts.
      const c = s.robot.current;
      const act = c?.phase === 'act' ? c : null;
      const type = act && db.station.get(act.cmd.station)?.type;
      if (act && act !== lastAct) {
        if (type === 'oven') sounds.door();
        else if (type === 'soda' || type === 'sauce') sounds.dispenser();
        else if (type !== 'cutting' || act.cmd.action !== 'put') sounds.clack();
        nextChop = 0.3;
      }
      lastAct = act;
      if (act && type === 'cutting' && act.cmd.action === 'put' && (nextChop -= dt) <= 0) {
        sounds.chop();
        nextChop = 0.22;
      }
    },
  };
}
