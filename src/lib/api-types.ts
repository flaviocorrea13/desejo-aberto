import type {
  Decision,
  Intensity,
  Reality,
  RoleChoice,
} from './cards';
import type { AgreementContent, AgreementStatusValue } from './agreement';

export type ApiErrorBody = {
  ok: false;
  error: { code: string; message: string; details?: unknown };
};

export type ApiOkBody<T> = { ok: true; data: T };

export type ApiBody<T> = ApiOkBody<T> | ApiErrorBody;

export type CoupleStatus = 'PENDING' | 'ACTIVE' | 'PAUSED' | 'ENDED';

export type CategoryProgress = {
  category: string;
  total: number;
  answered: number;
  myCompleted: boolean;
  /** Categoria liberada para os dois (matches visíveis). */
  revealed: boolean;
  /** 'unknown' até eu concluir; depois 'waiting' ou 'complete'. Nunca contagens do par. */
  peerStatus: 'unknown' | 'waiting' | 'complete';
};

export type ProgressView = {
  total: { answered: number; total: number };
  categories: CategoryProgress[];
};

export type CoupleSummary = {
  id: string;
  status: CoupleStatus;
  memberCount: number;
  isComplete: boolean;
  invite: { last4: string; expiresAt: string } | null;
};

export type Me = {
  id: string;
  email: string;
  ageConfirmedAt: string;
  couple: CoupleSummary | null;
};

export type MyResponse = {
  decision: Decision;
  intensity: Intensity | null;
  role: RoleChoice | null;
  reality: Reality;
  updatedAt: string;
};

export type CardView = {
  id: string;
  category: string;
  title: string;
  text: string;
  roles: [string, string] | null;
  myResponse: MyResponse | null;
};

export type CardsView = {
  total: number;
  answeredCount: number;
  items: CardView[];
};

export type MatchSummary = {
  cardId: string;
  category: string;
  title: string;
  matchedAt: string;
};

export type MatchDetailView = {
  card: {
    id: string;
    category: string;
    title: string;
    text: string;
    roles: [string, string] | null;
  };
  matchedAt: string;
  mine: { role: string | null; reality: Reality; intensity: Intensity | null };
  partner: { role: string | null; reality: Reality; intensity: Intensity | null };
  agreement: AgreementView | null;
  /** Aviso fixo exibido na tela, não confiar apenas no cliente. */
  warning: string;
};

export type AgreementView = AgreementContent & {
  id: string;
  cardId: string | null;
  scope: 'general' | 'card';
  status: AgreementStatusValue;
  myConfirmed: boolean;
  partnerConfirmed: boolean;
  updatedAt: string;
};

export type AgreementInput = AgreementContent;

export type PushKeyView = { enabled: boolean; publicKey: string | null };

export type HealthView = { ok: true; service: string; time: string };
