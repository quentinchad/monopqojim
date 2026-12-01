import React, { useEffect, useRef, useState } from 'react';
import { RULES } from '../../../shared/board.js';
import { playerById } from '../gameInfo.js';
import { createSubprime, SUBPRIME_DURATION, T_CRASH, T_CRY, STRIKES } from '../subprime.js';
import { subprimeSound } from '../sound.js';

// Carte « Crise des subprimes » : orage sur Wall Street, krach boursier et joueurs en larmes
export default function SubprimeCinematic({ event, state, onEnd }) {
  const who = playerById(state, event.pid);
  const mount = useRef(null);
  const [t, setT] = useState(0);
  const endRef = useRef(onEnd);
  endRef.current = onEnd;

  useEffect(() => {
    const el = mount.current;
    const players = state.players.filter((p) => p.status === 'alive');
    const film = createSubprime({ container: el, players, roomId: state.id });
    let size = '';
    let raf;
    let last = performance.now();
    let time = 0;
    let shown = -1;
    const tick = (now) => {
      // suit le temps réel, même si l'ordinateur affiche peu d'images par seconde
      time += Math.min(0.5, (now - last) / 1000);
      last = now;
      // débogage : window.__mqCineAt fait sauter la cinématique à cet instant (en secondes)
      if (window.__mqCineAt != null) { time = window.__mqCineAt; window.__mqCineAt = null; }
      const sig = `${el.clientWidth}x${el.clientHeight}`;
      if (sig !== size) { size = sig; film.resize(el.clientWidth, el.clientHeight); }
      film.update(time);
      const tenth = Math.floor(time * 10);
      if (tenth !== shown) { shown = tenth; setT(time); }
      if (time >= SUBPRIME_DURATION) { endRef.current?.(); return; }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const snd = subprimeSound({ crash: T_CRASH, cry: T_CRY, duration: SUBPRIME_DURATION, strikes: STRIKES });
    // filet de sécurité si l'onglet est en arrière-plan
    const safety = setTimeout(() => endRef.current?.(), (SUBPRIME_DURATION + 3) * 1000);
    return () => { cancelAnimationFrame(raf); clearTimeout(safety); snd.stop(); film.dispose(); };
  }, [event.id]);

  const flash = STRIKES.some((at) => t > at && t < at + 0.25);
  return (
    <div className={`cinematic-overlay subprime-overlay ${flash ? 'is-flash' : ''}`}>
      <div className="cinematic-stage">
        <div ref={mount} className="board3d" />
        <div className="cinematic-bars top" />
        <div className="cinematic-bars bottom" />
        {t < T_CRASH && (
          <div className="cinematic-caption">
            <div className="cc-title">🔔 WALL STREET, 18 H 02</div>
            <div>{who ? <><b style={{ color: who.color }}>{who.name}</b> tire une carte Chance… les marchés retiennent leur souffle.</> : 'Les marchés retiennent leur souffle.'}</div>
          </div>
        )}
        {t >= T_CRASH && t < T_CRY && <div className="subprime-crash">KRACH</div>}
        {t >= T_CRY && (
          <div className="subprime-title">
            <div className="st-head">📉 CRISE DES SUBPRIMES</div>
            <div className="st-sub">Pendant {RULES.CRISIS_ROUNDS} tours de table, tous les loyers et la revente des bâtiments sont divisés par 2. Les placements en bourse s’effondrent.</div>
          </div>
        )}
        <button className="btn tiny ghost cinematic-skip" onClick={onEnd}>Passer ⏭</button>
      </div>
    </div>
  );
}
