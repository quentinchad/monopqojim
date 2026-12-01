import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { BOARD } from '../activeBoard.js';
import { playerById } from '../gameInfo.js';
import { KAMIKAZE_DURATION, T_BOOM } from '../kamikaze.js';
import { kamikazeSound } from '../sound.js';
import { skinSources } from '../skin3d.js';

const Board3D = lazy(() => import('./Board3D.jsx'));

// Faillite kamikaze, montrée à tous : le joueur ruiné se fait sauter avec les bâtiments autour de lui
export default function KamikazeCinematic({ event, state, positions, onEnd }) {
  const p = playerById(state, event.pid);
  const [boom, setBoom] = useState(false);
  const cinematic = useMemo(() => ({
    key: event.id, kind: 'kamikaze', pid: event.pid, cells: event.cells, cell: event.cells[Math.floor(event.cells.length / 2)],
    destroyed: event.destroyed || [], color: p?.color, skin: p?.skin, ...skinSources(state.id, p),
  }), [event.id]);

  // filet de sécurité si le rendu 3D ne se termine pas (onglet en arrière-plan…)
  useEffect(() => {
    const to = setTimeout(onEnd, (KAMIKAZE_DURATION + 3) * 1000);
    const reveal = setTimeout(() => setBoom(true), (T_BOOM + 1) * 1000);
    const snd = kamikazeSound({ boom: T_BOOM, duration: KAMIKAZE_DURATION });
    return () => { clearTimeout(to); clearTimeout(reveal); snd.stop(); };
  }, [event.id]);

  const victims = (event.destroyed || []).filter((d) => d.owner !== event.pid);
  return (
    <div className={`cinematic-overlay kamikaze-overlay ${boom ? 'is-boom' : ''}`}>
      <div className="cinematic-stage">
        <Suspense fallback={<div className="loading3d">Chargement…</div>}>
          <Board3D state={state} positions={positions} onCellClick={() => {}} highlights={{}}
            cinematic={cinematic} onCinematicEnd={onEnd} onCinematicCue={(c) => c === 'boom' && setBoom(true)} />
        </Suspense>
        <div className="cinematic-bars top" />
        <div className="cinematic-bars bottom" />
        <div className={`cinematic-caption ${boom ? 'reveal' : ''}`}>
          <div className="cc-title">{boom ? '💥 BANZAÏ !' : '💣 KAMIKAZE'}</div>
          {boom ? (
            victims.length ? (
              <div>
                {victims.map((d, i) => {
                  const owner = playerById(state, d.owner);
                  return <span key={d.cell}>{i ? ', ' : ''}<b>{BOARD[d.cell]?.name}</b> (<b style={{ color: owner?.color }}>{owner?.name}</b>)</span>;
                })} rasé{victims.length > 1 ? 's' : ''} !
              </div>
            ) : <div>Rien à détruire autour… <b style={{ color: p?.color }}>{p?.name}</b> s’est sacrifié pour rien.</div>
          ) : (
            <div><b style={{ color: p?.color }}>{p?.name}</b> a tout perdu… et ne compte pas partir seul.</div>
          )}
        </div>
        <button className="btn tiny ghost cinematic-skip" onClick={onEnd}>Passer ⏭</button>
      </div>
    </div>
  );
}
