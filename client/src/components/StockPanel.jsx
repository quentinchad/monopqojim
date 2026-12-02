import React, { useState } from 'react';
import { RULES } from '../../../shared/board.js';
import { money, playerById } from '../gameInfo.js';
import { act } from '../net.js';

// tours de table restants avant une échéance exprimée en tours de joueur (comme le serveur)
const roundsLeft = (state, until) => {
  const alive = Math.max(1, state.players.filter((p) => p.status === 'alive').length);
  return Math.max(0, Math.ceil((until - (state.turnCount || 0)) / alive));
};

// Bandeau de la crise des subprimes, en haut du plateau tant qu'elle dure
export function CrisisBanner({ state }) {
  if (!state.crisis) return null;
  const alive = Math.max(1, state.players.filter((p) => p.status === 'alive').length);
  const left = Math.max(1, Math.ceil(state.crisis.turnsLeft / alive));
  return (
    <div className="crisis-banner" title="Loyers et revente des bâtiments divisés par 2 ; les placements en bourse sont gelés">
      📉 Crise des subprimes : loyers et revente des bâtiments ÷ 2 · encore {left} tour{left > 1 ? 's' : ''} de table
    </div>
  );
}

// Bourse : d'abord un vote pour l'ouvrir (la moitié des joueurs), puis placements bloqués quelques tours
export default function StockPanel({ state, me }) {
  const meP = playerById(state, me);
  const stock = state.stock || { on: false, votes: [], needed: 1 };
  const [amount, setAmount] = useState(100);
  if (state.phase !== 'playing' || !meP) return null;
  const voter = !meP.isBot && meP.status !== 'eliminated';

  if (!stock.on) {
    if (!voter) return null;
    const voted = stock.votes.includes(me);
    return (
      <div className="stock-panel closed">
        <button className={`btn wide ${voted ? 'primary' : ''}`} onClick={() => act('voteStock', { on: !voted })}
          title={`Ouvre la bourse pour toute la partie si la moitié des joueurs vote pour (${stock.needed} vote${stock.needed > 1 ? 's' : ''})`}>
          📈 {voted ? 'Vote pour la bourse ✓' : 'Voter pour ouvrir la bourse'} ({stock.votes.length}/{stock.needed})
        </button>
      </div>
    );
  }

  const invs = meP.investments || [];
  const alive = meP.status === 'alive';
  const max = Math.max(0, Math.floor(meP.money));
  const full = invs.length >= RULES.STOCK_MAX_ACTIVE;
  const clamp = (v) => Math.max(0, Math.min(max, Math.floor(+v || 0)));
  return (
    <div className={`stock-panel ${state.crisis ? 'in-crisis' : ''}`}>
      <h4 className="section-title">📈 Bourse {state.crisis && <span className="crash-tag">krach</span>}</h4>
      {alive && (
        <>
          <div className="stock-invest">
            <input type="number" min={RULES.STOCK_MIN} max={max} value={amount} onChange={(e) => setAmount(clamp(e.target.value))} />
            <button className="btn tiny" onClick={() => setAmount(clamp(max / 2))}>½</button>
            <button className="btn primary" disabled={full || amount < RULES.STOCK_MIN || amount > max}
              onClick={() => act('invest', { amount })}>Placer</button>
          </div>
          {full && <small className="stock-full">Maximum {RULES.STOCK_MAX_ACTIVE} placements en cours : attendez qu’un arrive à échéance.</small>}
          <small className="muted">
            Bloqué {RULES.STOCK_LOCK_ROUNDS} tours de table, puis +{Math.round(RULES.STOCK_RATE_MIN * 100)} à +{Math.round(RULES.STOCK_RATE_MAX * 100)} % garantis… sauf krach.
          </small>
        </>
      )}
      {invs.map((inv) => {
        const left = roundsLeft(state, inv.until);
        return (
          <div key={inv.id} className={`stock-row ${inv.crashed ? 'crashed' : ''}`}>
            {inv.crashed ? (
              <>
                <span>📉 {money(inv.amount)} → <b>{money(Math.floor(inv.value))}</b></span>
                <small>{state.crisis ? 'gelé pendant la crise' : 'remonte peu à peu'}</small>
                {alive && <button className="btn tiny ghost" onClick={() => act('sellInvestment', { id: inv.id })}>Vendre à perte</button>}
              </>
            ) : (
              <>
                <span>🔒 <b>{money(inv.amount)}</b></span>
                <small>{left > 0 ? `encore ${left} tour${left > 1 ? 's' : ''}` : 'au prochain tour'}</small>
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}

// Bouton de faillite : avec une carte Kamikaze, on peut choisir de tout faire sauter
export function BankruptButton({ state, me, className = 'btn ghost danger-text wide', label = '🏳️ Déclarer faillite' }) {
  const meP = playerById(state, me);
  const [choose, setChoose] = useState(false);
  if (meP?.status !== 'alive' || state.phase !== 'playing') return null;
  const goulag = state.settings.goulag && !meP.usedGoulag;
  const what = `Vos propriétés reviennent à la banque${goulag ? ' et vous partez au goulag' : ' et vous êtes éliminé'}.`;
  const click = () => {
    if (meP.kamikazeCards?.length) setChoose(true);
    else if (confirm(`Déclarer faillite ? ${what}`)) act('bankrupt');
  };
  return (
    <>
      <button className={className} onClick={click}>{label}</button>
      {choose && (
        <div className="modal-backdrop" onClick={() => setChoose(false)}>
          <div className="kamikaze-choice" onClick={(e) => e.stopPropagation()}>
            <h3>🏳️ Déclarer faillite</h3>
            <p>{what}</p>
            <p>💣 Vous avez une carte <b>Kamikaze</b> : vous pouvez tout faire sauter en partant, et détruire les bâtiments de votre case et des deux cases voisines.</p>
            <div className="row">
              <button className="btn danger" onClick={() => { setChoose(false); act('bankrupt', { kamikaze: true }); }}>💣 Faillite kamikaze</button>
              <button className="btn" onClick={() => { setChoose(false); act('bankrupt'); }}>Faillite simple</button>
              <button className="btn ghost" onClick={() => setChoose(false)}>Annuler</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
