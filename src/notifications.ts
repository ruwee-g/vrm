import {
  isPermissionGranted,
  onAction,
  requestPermission,
  sendNotification,
} from "@tauri-apps/plugin-notification";

export type NotificationPermissionState =
  | "granted"
  | "denied"
  | "prompt"
  | "unsupported";

export type NotificationTarget = {
  chatId: string;
  characterId: string;
};

export type NotificationContext = NotificationTarget & {
  title: string;
  body: string;
};

const MAX_TRACKED_CONTEXTS = 20;
const MAX_NOTIFICATION_ID = 2_147_483_647;

const contexts = new Map<number, NotificationContext>();
let idCounter = Math.floor(Math.random() * 1_000_000) + 1;
let lastPermission: NotificationPermissionState | null = null;
let askedDuringSend = false;

export function mapPermission(
  granted: boolean,
  requested: "default" | "denied" | "granted" | null,
): NotificationPermissionState {
  if (granted || requested === "granted") return "granted";
  if (requested === "denied") return "denied";
  return "prompt";
}

export async function notificationPermission(): Promise<NotificationPermissionState> {
  try {
    if (await isPermissionGranted()) {
      lastPermission = "granted";
      return lastPermission;
    }
    return lastPermission ?? "prompt";
  } catch {
    lastPermission = "unsupported";
    return lastPermission;
  }
}

/**
 * Requests notification access. Call from a user gesture (a button click) so
 * the system prompt is expected.
 */
export async function ensureNotificationPermission(): Promise<NotificationPermissionState> {
  try {
    if (await isPermissionGranted()) {
      lastPermission = "granted";
      return lastPermission;
    }
    const requested = await requestPermission();
    lastPermission = mapPermission(false, requested);
    return lastPermission;
  } catch {
    lastPermission = "unsupported";
    return lastPermission;
  }
}

async function hasPermissionForSend(): Promise<boolean> {
  try {
    if (await isPermissionGranted()) {
      lastPermission = "granted";
      return true;
    }
    if (askedDuringSend) return false;
    askedDuringSend = true;
    const requested = await requestPermission();
    lastPermission = mapPermission(false, requested);
    return lastPermission === "granted";
  } catch {
    lastPermission = "unsupported";
    return false;
  }
}

export function nextNotificationId(): number {
  idCounter += 1;
  if (idCounter > MAX_NOTIFICATION_ID) idCounter = 1;
  if (contexts.has(idCounter)) contexts.delete(idCounter);
  return idCounter;
}

function trackContext(id: number, context: NotificationContext): void {
  contexts.set(id, context);
  while (contexts.size > MAX_TRACKED_CONTEXTS) {
    const oldest = contexts.keys().next().value;
    if (oldest === undefined) break;
    contexts.delete(oldest);
  }
}

export async function notifyProactive(input: {
  title: string;
  body: string;
  context: NotificationTarget;
}): Promise<boolean> {
  if (!(await hasPermissionForSend())) return false;
  const id = nextNotificationId();
  try {
    sendNotification({
      id,
      title: input.title,
      body: input.body,
      group: "proactive",
      autoCancel: true,
      extra: {
        chatId: input.context.chatId,
        characterId: input.context.characterId,
      },
    });
  } catch {
    return false;
  }
  trackContext(id, {
    ...input.context,
    title: input.title,
    body: input.body,
  });
  return true;
}

export async function notifyTest(input: {
  title: string;
  body: string;
}): Promise<boolean> {
  if ((await ensureNotificationPermission()) !== "granted") return false;
  try {
    sendNotification({
      title: input.title,
      body: input.body,
      group: "test",
      autoCancel: true,
    });
    return true;
  } catch {
    return false;
  }
}

export async function onNotificationClick(
  handler: (context: NotificationContext | null) => void,
): Promise<() => void> {
  const listener = await onAction((event) => {
    if (event.actionId !== "tap") return;
    const id = event.notification?.id;
    const context = typeof id === "number" ? (contexts.get(id) ?? null) : null;
    if (typeof id === "number") contexts.delete(id);
    handler(context);
  });
  return () => {
    void listener.unregister();
  };
}
