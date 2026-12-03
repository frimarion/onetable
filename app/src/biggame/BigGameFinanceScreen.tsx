import { useState } from 'react';
import './biggame.css';
import type { Club, Snapshot } from '../../shared/model';
import { ClubFinance } from '../ClubFinance';
import type { ExportPayments } from '../PaymentReport';
import { Heading } from '../widgets';
import { BigGameCashDesk } from './BigGameFinanceReportsTab';

export default function BigGameFinanceScreen({
  club,
  data,
  canTournamentFinance,
  exportPayments,
  openTournament,
  onChanged,
}: {
  club: Club;
  data?: Snapshot;
  canTournamentFinance: boolean;
  exportPayments: ExportPayments;
  openTournament: (tournamentId: string) => void;
  onChanged?: () => void;
}) {
  const [tab, setTab] = useState<'bar' | 'tournaments'>('bar');
  const activeTab: 'bar' | 'tournaments' = canTournamentFinance ? tab : 'bar';

  return (
    <div className="biggame-hub crm-stack">
      <Heading
        title="Финансы и касса"
        subtitle={
          canTournamentFinance
            ? `${club.name} · Единый финансовый контур: касса бара/услуг, депозиты и турнирные расчёты`
            : `${club.name} · Касса бара, кухни, кальяна, Lounge и депозиты резидентов`
        }
      />

      {canTournamentFinance && (
        <div className="tabs" aria-label="Финансовые контуры клуба">
          <button type="button" aria-pressed={activeTab === 'bar'} onClick={() => setTab('bar')}>
            Бар, кухня и депозиты
          </button>
          <button type="button" aria-pressed={activeTab === 'tournaments'} onClick={() => setTab('tournaments')}>
            Турнирные расчёты
          </button>
        </div>
      )}

      {activeTab === 'bar' && <BigGameCashDesk onChanged={onChanged} />}

      {activeTab === 'tournaments' && canTournamentFinance && (
        data ? (
          <ClubFinance
            data={data}
            embedded
            exportPayments={exportPayments}
            openTournament={openTournament}
          />
        ) : (
          <p className="empty">В клубе пока нет созданных турниров для расчёта турнирной ведомости</p>
        )
      )}
    </div>
  );
}
