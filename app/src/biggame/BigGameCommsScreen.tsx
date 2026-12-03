import { useState } from 'react';
import './biggame.css';
import type { Club } from '../../shared/model';
import { Heading } from '../widgets';
import { BigGameChats, type useChatList } from './BigGameChats';
import { BigGameFeedbackTab } from './BigGameFeedbackTab';
import type { useBigGameOverview } from './useBigGameOverview';

export default function BigGameCommsScreen({
  club,
  state,
  chatList,
}: {
  club: Club;
  state: ReturnType<typeof useBigGameOverview>;
  chatList: ReturnType<typeof useChatList>;
}) {
  const perms = state.overview?.actor.permissions ?? [];
  const canChat = perms.includes('chats');
  const canFeedback = perms.includes('feedback');

  const [tab, setTab] = useState<'chats' | 'feedback'>(canChat ? 'chats' : 'feedback');
  const [focusPlayerId, setFocusPlayerId] = useState<string | null>(null);

  const activeTab: 'chats' | 'feedback' = !canChat ? 'feedback' : !canFeedback ? 'chats' : tab;

  function openGuestChat(playerId: string) {
    if (!canChat) return;
    setFocusPlayerId(playerId);
    setTab('chats');
  }

  return (
    <div className="biggame-hub crm-stack">
      <Heading
        title={canChat ? 'Чаты и отзывы' : 'Отзывы гостей'}
        subtitle={
          canChat
            ? `${club.name} · Единое окно консьержа (приложение и Telegram) и оценки после визитов`
            : `${club.name} · Оценки атмосферы, сервиса и организации после посещений`
        }
      />

      {canChat && canFeedback && (
        <div className="tabs" aria-label="Коммуникации и обратная связь">
          <button type="button" aria-pressed={activeTab === 'chats'} onClick={() => setTab('chats')}>
            Диалоги консьержа
            {chatList.unread > 0 && (
              <span aria-label={`Непрочитанных сообщений: ${chatList.unread}`}>{chatList.unread}</span>
            )}
          </button>
          <button type="button" aria-pressed={activeTab === 'feedback'} onClick={() => setTab('feedback')}>
            Отзывы гостей
            {(state.overview?.metrics.feedbacksCount ?? 0) > 0 && (
              <span>{state.overview?.metrics.feedbacksCount}</span>
            )}
          </button>
        </div>
      )}

      {activeTab === 'chats' && canChat && (
        <BigGameChats
          list={chatList}
          focusPlayerId={focusPlayerId}
          onFocusedPlayerHandled={() => setFocusPlayerId(null)}
        />
      )}
      {activeTab === 'feedback' && canFeedback && (
        <BigGameFeedbackTab onOpenChat={canChat ? openGuestChat : undefined} />
      )}
    </div>
  );
}
