export type MemberRole = 'owner' | 'admin' | 'marketer' | 'concierge' | 'floor' | 'dealer';
export type StaffRole = Exclude<MemberRole, 'owner'>;

export const roleLabels: Record<MemberRole, string> = {
  owner: 'Владелец',
  admin: 'Управляющий',
  marketer: 'Маркетолог',
  concierge: 'Консьерж / ресепшен',
  floor: 'Флор',
  dealer: 'Дилер',
};

export const roleDescriptions: Record<MemberRole, string> = {
  owner: 'Полный доступ ко всем разделам клуба, финансам, приложению, выгрузкам и управлению командой.',
  admin: 'Операционное управление клубом: турниры, зал, чаты, маркетинг, CRM, касса бара и журнал аудита.',
  marketer: 'Маркетинг, UTM-кампании, партнёрства, рассылки, рефералы, когорты удержания, отзывы и контент приложения (без открытых ПДн 152-ФЗ и без управления столами).',
  concierge: 'Ресепшен и QR-пропуск, заказы к боксам, бронирование Lounge, диалоги консьержа, отзывы и карточки резидентов.',
  floor: 'Живое управление турниром и таймером в зале, проверка QR-пропуска гостей на входе и калькулятор рейтинга.',
  dealer: 'Планшет назначенного игрового стола: посадка из очереди, реэнтри, аддоны и таймер турнира.',
};

export type OfficeSectionId =
  | 'bg-overview'
  | 'bg-hall'
  | 'tournaments'
  | 'bg-chats'
  | 'crm'
  | 'bg-marketing'
  | 'finance'
  | 'rating'
  | 'bg-app'
  | 'accounts';

export type NavGroupId = 'operations' | 'growth' | 'management';

export const navGroupLabels: Record<NavGroupId, string> = {
  operations: 'Зал и игра',
  growth: 'Гости и маркетинг',
  management: 'Управление',
};

const BIGGAME_SECTIONS_BY_ROLE: Record<MemberRole, readonly OfficeSectionId[]> = {
  owner: [
    'bg-overview',
    'bg-hall',
    'tournaments',
    'bg-chats',
    'crm',
    'bg-marketing',
    'finance',
    'rating',
    'bg-app',
    'accounts',
  ],
  admin: [
    'bg-overview',
    'bg-hall',
    'tournaments',
    'bg-chats',
    'crm',
    'bg-marketing',
    'finance',
    'rating',
    'bg-app',
    'accounts',
  ],
  marketer: [
    'bg-overview',
    'bg-marketing',
    'crm',
    'bg-chats',
    'bg-app',
  ],
  concierge: [
    'bg-hall',
    'bg-chats',
    'crm',
    'bg-overview',
  ],
  floor: [
    'tournaments',
    'bg-hall',
    'rating',
    'bg-overview',
  ],
  dealer: [],
};

const STANDARD_SECTIONS_BY_ROLE: Record<MemberRole, readonly OfficeSectionId[]> = {
  owner: ['tournaments', 'finance', 'rating', 'crm', 'accounts'],
  admin: ['tournaments', 'rating', 'crm'],
  marketer: ['crm'],
  concierge: ['crm'],
  floor: ['tournaments', 'rating'],
  dealer: [],
};

export function allowedOfficeSections(options: {
  isBigGame: boolean;
  prodMode: boolean;
  memberRole?: MemberRole;
}): readonly OfficeSectionId[] {
  const { isBigGame, prodMode, memberRole } = options;
  const effectiveRole: MemberRole = prodMode ? (memberRole ?? 'floor') : 'owner';
  if (isBigGame) {
    return BIGGAME_SECTIONS_BY_ROLE[effectiveRole] ?? [];
  }
  if (!prodMode) {
    return ['tournaments', 'finance', 'rating', 'crm'];
  }
  return STANDARD_SECTIONS_BY_ROLE[effectiveRole] ?? ['tournaments'];
}

export function defaultOfficeSection(options: {
  isBigGame: boolean;
  prodMode: boolean;
  memberRole?: MemberRole;
  preferredStart?: 'live' | 'tournaments' | 'crm';
}): OfficeSectionId {
  const { isBigGame, prodMode, memberRole, preferredStart } = options;
  const allowed = allowedOfficeSections({ isBigGame, prodMode, memberRole });
  if (!allowed.length) return 'tournaments';

  if (isBigGame) {
    const role: MemberRole = prodMode ? (memberRole ?? 'owner') : 'owner';
    if (role === 'concierge') return 'bg-hall';
    if (role === 'marketer') return 'bg-marketing';
    if (role === 'floor') return 'tournaments';
    return 'bg-overview';
  }

  if (preferredStart === 'crm' && allowed.includes('crm')) return 'crm';
  return allowed[0];
}

export function canManageTournaments(prodMode: boolean, memberRole?: MemberRole): boolean {
  if (!prodMode) return true;
  return memberRole === 'owner' || memberRole === 'admin';
}

export type ClubAccount = { id: string; email: string; name: string; role: MemberRole; tableNo: number | null };
export type ClubInvitation = { email: string; role: MemberRole; tableNo: number | null; expiresAt: number };
export type ClubAccounts = { members: ClubAccount[]; invitations: ClubInvitation[] };
