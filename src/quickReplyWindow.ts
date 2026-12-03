import { emitTo, listen } from "@tauri-apps/api/event";
import { WebviewWindow } from "@tauri-apps/api/webviewWindow";

export const QUICK_REPLY_LABEL = "quick-reply";
export const QUICK_REPLY_OPEN_EVENT = "quick-reply-open";
export const QUICK_REPLY_SUBMIT_EVENT = "quick-reply-submit";
export const QUICK_REPLY_OPEN_CHAT_EVENT = "quick-reply-open-chat";

export type QuickReplyPayload = {
  chatId: string;
  characterId: string;
  title: string;
  body: string;
};

export type QuickReplySubmit = {
  text: string;
  chatId: string;
  characterId: string;
};

export type QuickReplyChatTarget = {
  chatId: string;
  characterId: string;
};

export function parseQuickReplyParams(search: string): QuickReplyPayload | null {
  const params = new URLSearchParams(search);
  if (params.get("window") !== QUICK_REPLY_LABEL) return null;
  return {
    chatId: params.get("chatId") ?? "",
    characterId: params.get("characterId") ?? "",
    title: params.get("title") ?? "",
    body: params.get("body") ?? "",
  };
}

export function readQuickReplyPayload(): QuickReplyPayload | null {
  if (typeof window === "undefined") return null;
  return parseQuickReplyParams(window.location.search);
}

export async function openQuickReply(payload: QuickReplyPayload): Promise<void> {
  let existing: WebviewWindow | null = null;
  try {
    existing = await WebviewWindow.getByLabel(QUICK_REPLY_LABEL);
  } catch {
    existing = null;
  }
  if (existing) {
    await emitTo(QUICK_REPLY_LABEL, QUICK_REPLY_OPEN_EVENT, payload);
    await existing.show();
    await existing.setFocus();
    return;
  }

  const params = new URLSearchParams({
    window: QUICK_REPLY_LABEL,
    chatId: payload.chatId,
    characterId: payload.characterId,
    title: payload.title,
    body: payload.body,
  });

  await new Promise<void>((resolve, reject) => {
    const win = new WebviewWindow(QUICK_REPLY_LABEL, {
      url: `?${params.toString()}`,
      title: payload.title,
      width: 384,
      height: 216,
      center: true,
      resizable: false,
      decorations: false,
      transparent: true,
      alwaysOnTop: true,
      skipTaskbar: true,
      shadow: false,
    });
    void win.once("tauri://created", () => {
      void win.setFocus().catch(() => {});
      resolve();
    });
    void win.once("tauri://error", (event) =>
      reject(new Error(String(event.payload))),
    );
  });
}

export async function listenQuickReplyOpen(
  handler: (payload: QuickReplyPayload) => void,
): Promise<() => void> {
  return listen<QuickReplyPayload>(QUICK_REPLY_OPEN_EVENT, ({ payload }) =>
    handler(payload),
  );
}

export async function submitQuickReply(payload: QuickReplySubmit): Promise<void> {
  await emitTo("main", QUICK_REPLY_SUBMIT_EVENT, payload);
}

export async function openQuickReplyChat(
  payload: QuickReplyChatTarget,
): Promise<void> {
  await emitTo("main", QUICK_REPLY_OPEN_CHAT_EVENT, payload);
}

export async function listenQuickReplySubmit(
  handler: (payload: QuickReplySubmit) => void,
): Promise<() => void> {
  return listen<QuickReplySubmit>(QUICK_REPLY_SUBMIT_EVENT, ({ payload }) =>
    handler(payload),
  );
}

export async function listenQuickReplyOpenChat(
  handler: (payload: QuickReplyChatTarget) => void,
): Promise<() => void> {
  return listen<QuickReplyChatTarget>(QUICK_REPLY_OPEN_CHAT_EVENT, ({ payload }) =>
    handler(payload),
  );
}
