import { asRecord } from '../../../shared/label-text.ts';
import { questionLimit } from '../../../shared/coach.ts';
import { workspaceKey } from '../cloud/policy.ts';

export type SavedTurn = { question: string; answer: string };
export type Conversation = { id: string; title: string; turns: SavedTurn[] };
export type ChatHistory = { version: 1; enabled: boolean; conversations: Conversation[] };
export const coachHistoryKey = (owner: string) => workspaceKey('foodlens.coach.v1', owner);

export function historyState(raw: string | null): ChatHistory {
  const empty: ChatHistory = { version: 1, enabled: false, conversations: [] };
  if (!raw || raw.length > 480_000) return empty;
  try {
    const value = asRecord(JSON.parse(raw));
    if (value?.version !== 1 || value.enabled !== true || !Array.isArray(value.conversations)) return empty;
    return { ...empty, enabled: true, conversations: value.conversations.slice(0, 8).flatMap((item) => {
      const entry = asRecord(item);
      if (!entry || typeof entry.id !== 'string' || !/^[\w-]{1,80}$/.test(entry.id)
        || typeof entry.title !== 'string' || !Array.isArray(entry.turns)) return [];
      const turns = entry.turns.slice(-12).flatMap((value) => {
        const turn = asRecord(value);
        return typeof turn?.question === 'string' && typeof turn.answer === 'string'
          ? [{ question: turn.question.slice(0, questionLimit), answer: turn.answer.slice(0, 3200) }] : [];
      });
      return [{ id: entry.id, title: entry.title.slice(0, 80), turns }];
    }) };
  } catch { return empty; }
}
