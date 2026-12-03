import { beforeEach, describe, expect, it, vi } from "vitest";

const plugin = vi.hoisted(() => ({
  isPermissionGranted: vi.fn<() => Promise<boolean>>(),
  requestPermission: vi.fn<() => Promise<NotificationPermission>>(),
  sendNotification: vi.fn(),
  onAction: vi.fn(),
}));

vi.mock("@tauri-apps/plugin-notification", () => plugin);

type ActionEvent = {
  actionId: string;
  inputValue: string | null;
  notification: { id: number } | null;
};
type ActionHandler = (event: ActionEvent) => void;

async function loadNotifications() {
  vi.resetModules();
  return import("./notifications");
}

async function loadWithActionListener() {
  const mod = await loadNotifications();
  let handle: ActionHandler | null = null;
  plugin.onAction.mockImplementation(async (callback: ActionHandler) => {
    handle = callback;
    return { unregister: vi.fn() };
  });
  const received: Array<{ chatId: string; characterId: string } | null> = [];
  const unlisten = await mod.onNotificationClick((context) => received.push(context));
  const fire = (event: ActionEvent) => {
    if (!handle) throw new Error("notification listener was not registered");
    handle(event);
  };
  return { ...mod, received, fire, unlisten };
}

describe("notifications", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    plugin.isPermissionGranted.mockResolvedValue(true);
    plugin.requestPermission.mockResolvedValue("granted");
  });

  it("maps permission states", async () => {
    const { mapPermission } = await loadNotifications();
    expect(mapPermission(true, "default")).toBe("granted");
    expect(mapPermission(false, "granted")).toBe("granted");
    expect(mapPermission(false, "denied")).toBe("denied");
    expect(mapPermission(false, "default")).toBe("prompt");
    expect(mapPermission(false, null)).toBe("prompt");
  });

  it("generates unique positive 32-bit ids", async () => {
    const { nextNotificationId } = await loadNotifications();
    const ids = new Set<number>();
    for (let index = 0; index < 2000; index += 1) {
      const id = nextNotificationId();
      expect(Number.isInteger(id)).toBe(true);
      expect(id).toBeGreaterThan(0);
      expect(id).toBeLessThan(2_147_483_648);
      ids.add(id);
    }
    expect(ids.size).toBe(2000);
  });

  it("sends a proactive notification with its context", async () => {
    const { notifyProactive } = await loadNotifications();
    const ok = await notifyProactive({
      title: "Nova",
      body: "Hi there",
      context: { chatId: "chat-1", characterId: "char-1" },
    });

    expect(ok).toBe(true);
    expect(plugin.sendNotification).toHaveBeenCalledTimes(1);
    const options = plugin.sendNotification.mock.calls[0][0];
    expect(options.title).toBe("Nova");
    expect(options.body).toBe("Hi there");
    expect(options.autoCancel).toBe(true);
    expect(options.extra).toEqual({ chatId: "chat-1", characterId: "char-1" });
    expect(typeof options.id).toBe("number");
  });

  it("resolves the context on a tap and ignores other actions", async () => {
    const { notifyProactive, received, fire } = await loadWithActionListener();

    await notifyProactive({
      title: "Nova",
      body: "Hi there",
      context: { chatId: "chat-1", characterId: "char-1" },
    });
    const options = plugin.sendNotification.mock.calls[0][0];

    fire({ actionId: "other", inputValue: null, notification: { id: options.id } });
    expect(received).toEqual([]);

    fire({ actionId: "tap", inputValue: null, notification: { id: options.id } });
    expect(received).toEqual([
      {
        chatId: "chat-1",
        characterId: "char-1",
        title: "Nova",
        body: "Hi there",
      },
    ]);

    fire({ actionId: "tap", inputValue: null, notification: { id: options.id } });
    expect(received).toHaveLength(2);
    expect(received[1]).toBeNull();
  });

  it("does not send without permission", async () => {
    plugin.isPermissionGranted.mockResolvedValue(false);
    plugin.requestPermission.mockResolvedValue("denied");
    const { notifyProactive } = await loadNotifications();

    const ok = await notifyProactive({
      title: "Nova",
      body: "Hi there",
      context: { chatId: "chat-1", characterId: "char-1" },
    });

    expect(ok).toBe(false);
    expect(plugin.sendNotification).not.toHaveBeenCalled();
  });

  it("requests permission and remembers a denial", async () => {
    plugin.isPermissionGranted.mockResolvedValue(false);
    plugin.requestPermission.mockResolvedValue("denied");
    const { ensureNotificationPermission, notificationPermission } =
      await loadNotifications();

    expect(await ensureNotificationPermission()).toBe("denied");
    expect(await notificationPermission()).toBe("denied");
  });

  it("keeps only the latest 20 contexts", async () => {
    const { notifyProactive, received, fire } = await loadWithActionListener();

    for (let index = 0; index < 25; index += 1) {
      await notifyProactive({
        title: "Nova",
        body: `Message ${index}`,
        context: { chatId: `chat-${index}`, characterId: `char-${index}` },
      });
    }
    const ids = plugin.sendNotification.mock.calls.map((call) => call[0].id);

    fire({ actionId: "tap", inputValue: null, notification: { id: ids[0] } });
    fire({ actionId: "tap", inputValue: null, notification: { id: ids[24] } });

    expect(received).toEqual([
      null,
      {
        chatId: "chat-24",
        characterId: "char-24",
        title: "Nova",
        body: "Message 24",
      },
    ]);
  });
});
