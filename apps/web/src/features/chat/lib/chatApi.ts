/** 學習聊天 API 的薄包裝（docs/design/chat.md §1）。寫法同學習助手的 assistApi.ts：只檢查最上層的形狀。 */
import type { ChatAccepted, ChatThreadDetail, ChatThreadListResponse, SendChatMessageBody } from '@gsat/shared';
import { ApiRequestError, api, type ApiPath } from '../../../lib/api';

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function expect<T>(body: unknown, ok: (v: Record<string, unknown>) => boolean): T {
  if (!isObject(body) || !ok(body)) throw new ApiRequestError(200, 'not_configured', '回應格式不符');
  return body as T;
}

const threadPath = (id: string): ApiPath => `/api/chat/threads/${encodeURIComponent(id)}`;
const isAccepted = (v: Record<string, unknown>) => typeof v['thread_id'] === 'string' && typeof v['message_id'] === 'string';

export async function listChatThreads(cursor: string | null = null, signal?: AbortSignal): Promise<ChatThreadListResponse> {
  const path: ApiPath = `/api/chat/threads${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`;
  return expect(await api(path, signal ? { signal } : {}), (v) => Array.isArray(v['threads']));
}

export async function getChatThread(id: string, signal?: AbortSignal): Promise<ChatThreadDetail> {
  return expect(await api(threadPath(id), signal ? { signal } : {}), (v) => typeof v['id'] === 'string' && Array.isArray(v['messages']) && 'pending' in v);
}

/** threadId 是 null：開新對話並送出第一則；否則接著問。兩者都回 202。 */
export async function sendChatMessage(threadId: string | null, body: SendChatMessageBody): Promise<ChatAccepted> {
  const path: ApiPath = threadId === null ? '/api/chat/threads' : `/api/chat/threads/${encodeURIComponent(threadId)}/messages`;
  return expect(await api(path, { method: 'POST', body }), isAccepted);
}

/** 有進行中的一輪時 409。 */
export async function deleteChatThread(id: string): Promise<void> {
  await api(threadPath(id), { method: 'DELETE' });
}
