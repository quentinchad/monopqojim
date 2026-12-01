import React, { useEffect, useRef, useState } from 'react';
import { playerById, money } from '../gameInfo.js';
import { createBaldChase, BALD_DURATION, T_OUT, T_CATCH, T_AFTER } from '../baldChase.js';
import { baldChaseSound } from '../sound.js';

// Carte « chauves » : une bande de chauves sort du salon de coiffure, poursuit le joueur et le détrousse
export default function BaldChaseCinematic({ event, state, onEnd }) {
  const victim = playerById(state, event.pid);
  const mount = useRef(null);
  const [t, setT] = useState(0);
  const endRef = useRef(onEnd);
  endRef.current = onEnd;

  useEffect(() => {
    const el = mount.current;
    const film = createBaldChase({ container: el, victim, roomId: state.id });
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
      if (time >= BALD_DURATION) { endRef.current?.(); return; }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const snd = baldChaseSound({ out: T_OUT, catchAt: T_CATCH, after: T_AFTER, duration: BALD_DURATION });
    // filet de sécurité si l'onglet est en arrière-plan
    const safety = setTimeout(() => endRef.current?.(), (BALD_DURATION + 3) * 1000);
    return () => { cancelAnimationFrame(raf); clearTimeout(safety); snd.stop(); film.dispose(); };
  }, [event.id]);

  const name = <b style={{ color: victim?.color }}>{victim?.name}</b>;
  return (
    <div className="cinematic-overlay bald-overlay">
      <div className="cinematic-stage">
        <div ref={mount} className="board3d" />
        <div className="cinematic-bars top" />
        <div className="cinematic-bars bottom" />
        <div className="cinematic-caption bald-caption">
          {t < T_OUT ? (
            <><div className="cc-title">☀️ UNE BALADE TRANQUILLE</div><div>{name} flâne devant le salon de coiffure…</div></>
          ) : t < T_CATCH ? (
            <><div className="cc-title">💈 LES CHAUVES ATTAQUENT !</div><div>Ils ont besoin d’argent pour le coiffeur… {name} prend ses jambes à son cou !</div></>
          ) : (
            <><div className="cc-title">💸 DÉTROUSSÉ !</div><div>{event.amount ? <>{name} perd <b>{money(event.amount)}</b>… et les chauves repartent avec une coupe toute neuve !</> : <>Poches vides… mais les chauves repartent quand même avec une coupe toute neuve !</>}</div></>
          )}
        </div>
        <button className="btn tiny ghost cinematic-skip" onClick={onEnd}>Passer ⏭</button>
      </div>
    </div>
  );
}
