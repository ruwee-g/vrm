import type { RefObject } from "react";
import { useEffect, useRef } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { notifyProactive } from "./notifications";
import { requestProactiveReply } from "./llm";
import { normalizeSceneId, normalizeTimeOfDay, scenePrompt } from "./scenes";
import {
  GREETING_AWAY_MS,
  TICK_MS,
  loadLastProactiveAt,
  loadLastProactiveKind,
  saveLastProactiveAt,
  saveLastProactiveKind,
  shouldFireRandom,
  shouldFollowUp,
  shouldGreetOnFocus,
  type ProactiveGates,
  type ProactiveReplyKind,
} from "./proactive";
import { parseReaction } from "./reactions";
import type { AppSettings, Character, ChatMessage } from "./store";

export type ProactiveGeneration = { controller: AbortController; requestId: number };
export type UseProactiveActivityArgs = {
  settingsRef: RefObject<AppSettings>;
  charactersRef: RefObject<Character[]>;
  activeCharacterIdRef: RefObject<string>;
  chatKeyRef: RefObject<string>;
  messagesRef: RefObject<ChatMessage[]>;
  groupPartnerIdRef: RefObject<string | null>;
  generationRef: RefObject<ProactiveGeneration | null>;
  generationRequestIdRef: RefObject<number>;
  readyRef: RefObject<boolean>;
  enqueueLlm: <T>(task: () => Promise<T>) => Promise<T>;
  currentChatKey: () => string;
  sendBotMessage: (raw: string, options?: { speakerId?: string; chatId?: string }) => Promise<boolean>;
  readLocalChat: (chatId: string) => Promise<ChatMessage[]>;
  setGenerating: (value: boolean) => void;
};

export function useProactiveActivity(args: UseProactiveActivityArgs): {
  noteInteraction: () => void;
} {
  const argsRef = useRef(args);
  argsRef.current = args;

  const lastInteractionAtRef = useRef(Date.now());
  const lastProactiveAtRef = useRef(
    loadLastProactiveAt(args.activeCharacterIdRef.current),
  );
  const lastProactiveKindRef = useRef<ProactiveReplyKind | null>(
    loadLastProactiveKind(args.activeCharacterIdRef.current),
  );
  const cooldownCharacterIdRef = useRef(args.activeCharacterIdRef.current);
  const awaySinceRef = useRef<number | null>(null);
  const greetedForAwaySinceRef = useRef<number | null>(null);
  const busyRef = useRef(false);
  const controllerRef = useRef<AbortController | null>(null);
  const requestIdRef = useRef(0);
  const chatIdRef = useRef(args.currentChatKey());
  const characterIdRef = useRef(args.activeCharacterIdRef.current);
  const contextKeyRef = useRef(
    `${chatIdRef.current}|${characterIdRef.current}`,
  );

  useEffect(() => {
    const win = getCurrentWindow();
    let disposed = false;
    let unlisten: (() => void) | null = null;
    let ticking = false;
    let warnedAboutFocus = false;

    const isWindowFocused = async (): Promise<boolean> => {
      try {
        return await win.isFocused();
      } catch (error) {
        if (!warnedAboutFocus) {
          warnedAboutFocus = true;
          console.warn("Couldn't read window focus; assuming background", error);
        }
        // Prefer a redundant notification over silently losing one when the
        // window state cannot be read.
        return false;
      }
    };

    const refreshCooldown = (characterId: string) => {
      if (cooldownCharacterIdRef.current === characterId) return;
      cooldownCharacterIdRef.current = characterId;
      lastProactiveAtRef.current = loadLastProactiveAt(characterId);
      lastProactiveKindRef.current = loadLastProactiveKind(characterId);
    };

    const refreshContext = (current: UseProactiveActivityArgs) => {
      const key = `${current.chatKeyRef.current}|${current.activeCharacterIdRef.current}`;
      if (contextKeyRef.current === key) return;
      contextKeyRef.current = key;
      lastInteractionAtRef.current = Date.now();
      awaySinceRef.current = null;
      greetedForAwaySinceRef.current = null;
      refreshCooldown(current.activeCharacterIdRef.current);
    };

    const buildGates = (now: number): ProactiveGates => {
      const current = argsRef.current;
      const characterId = current.activeCharacterIdRef.current;
      refreshContext(current);
      refreshCooldown(characterId);
      const character = current.charactersRef.current.find(
        (item) => item.id === characterId,
      );
      let lastBotMessageAt: number | null = null;
      let lastUserMessageAt: number | null = null;
      for (const message of current.messagesRef.current) {
        if (message.pending || !Number.isFinite(message.createdAt)) continue;
        const createdAt = message.createdAt as number;
        if (message.from === "bot") {
          lastBotMessageAt = Math.max(lastBotMessageAt ?? 0, createdAt);
        } else {
          lastUserMessageAt = Math.max(lastUserMessageAt ?? 0, createdAt);
        }
      }
      return {
        now,
        enabled: character?.proactive ?? true,
        ready: current.readyRef.current,
        busy: busyRef.current,
        hasPending: current.messagesRef.current.some(
          (message) => message.pending && message.from === "user",
        ),
        isGroupChat:
          current.chatKeyRef.current.startsWith("group:") ||
          current.groupPartnerIdRef.current !== null,
        lastInteractionAt: lastInteractionAtRef.current,
        lastProactiveAt: lastProactiveAtRef.current,
        lastBotMessageAt,
        lastUserMessageAt,
        lastProactiveKind: lastProactiveKindRef.current,
      };
    };

    const cancelInFlight = () => {
      const current = argsRef.current;
      if (!busyRef.current) return;
      controllerRef.current?.abort();
      if (current.generationRef.current?.requestId === requestIdRef.current) {
        current.generationRef.current = null;
      }
      controllerRef.current = null;
      busyRef.current = false;
      current.setGenerating(false);
      lastInteractionAtRef.current = Date.now();
      refreshCooldown(current.activeCharacterIdRef.current);
    };

    const cancelIfStale = () => {
      const current = argsRef.current;
      if (!busyRef.current) return;
      const character = current.charactersRef.current.find(
        (item) => item.id === current.activeCharacterIdRef.current,
      );
      if (
        current.currentChatKey() !== chatIdRef.current ||
        current.activeCharacterIdRef.current !== characterIdRef.current ||
        !current.readyRef.current ||
        character?.proactive === false
      ) {
        cancelInFlight();
      }
    };

    const startGeneration = async (kind: ProactiveReplyKind) => {
      const current = argsRef.current;
      const characterId = current.activeCharacterIdRef.current;
      const character = current.charactersRef.current.find(
        (item) => item.id === characterId,
      );
      if (!character || !current.readyRef.current) return;

      const chatId = current.currentChatKey();
      const requestId = ++current.generationRequestIdRef.current;
      const controller = new AbortController();
      requestIdRef.current = requestId;
      controllerRef.current = controller;
      current.generationRef.current = { controller, requestId };
      chatIdRef.current = chatId;
      characterIdRef.current = characterId;
      busyRef.current = true;
      current.setGenerating(true);

      try {
        const history = await current.readLocalChat(chatId);
        if (controller.signal.aborted) return;

        const scene = scenePrompt(
          normalizeSceneId(current.settingsRef.current.sceneId),
          normalizeTimeOfDay(current.settingsRef.current.sceneTimeOfDay),
          false,
        );
        const reply = await current.enqueueLlm(() =>
          requestProactiveReply({
            settings: current.settingsRef.current,
            character,
            history,
            kind,
            scene,
            signal: controller.signal,
          }),
        );

        const latest = argsRef.current;
        if (
          disposed ||
          controller.signal.aborted ||
          latest.generationRef.current?.requestId !== requestId ||
          latest.currentChatKey() !== chatId ||
          latest.activeCharacterIdRef.current !== characterId ||
          !latest.readyRef.current
        ) {
          return;
        }

        const saved = await latest.sendBotMessage(reply, { chatId });
        if (!saved) return;
        const sentAt = Date.now();
        saveLastProactiveAt(characterId, sentAt);
        lastProactiveAtRef.current = sentAt;
        lastProactiveKindRef.current = kind;
        saveLastProactiveKind(characterId, kind);

        if (!(await isWindowFocused())) {
          await notifyProactive({
            title: character.name,
            body: parseReaction(reply).text,
            context: { chatId, characterId },
          }).catch(() => {});
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          console.error("Не удалось отправить проактивное сообщение", error);
        }
      } finally {
        const current = argsRef.current;
        if (requestIdRef.current === requestId) {
          busyRef.current = false;
          controllerRef.current = null;
        }
        if (current.generationRef.current?.requestId === requestId) {
          current.generationRef.current = null;
          current.setGenerating(false);
        }
      }
    };

    void win
      .onFocusChanged(({ payload: focused }) => {
        const now = Date.now();
        cancelIfStale();
        if (!focused) {
          if (awaySinceRef.current === null) awaySinceRef.current = now;
          return;
        }
        const awaySince = awaySinceRef.current;
        if (awaySince !== null) {
          const awayMs = now - awaySince;
          if (
            !argsRef.current.generationRef.current &&
            awayMs >= GREETING_AWAY_MS &&
            greetedForAwaySinceRef.current !== awaySince &&
            shouldGreetOnFocus({ ...buildGates(now), awayMs })
          ) {
            greetedForAwaySinceRef.current = awaySince;
            lastProactiveAtRef.current = now;
            lastInteractionAtRef.current = now;
            awaySinceRef.current = null;
            void startGeneration("greeting");
            return;
          }
        }
        awaySinceRef.current = null;
        lastInteractionAtRef.current = now;
      })
      .then((fn) => {
        if (disposed) fn();
        else unlisten = fn;
      })
      .catch((error) => console.error("Не удалось слушать фокус окна", error));

    const timer = setInterval(() => {
      if (disposed || ticking) return;
      ticking = true;
      void (async () => {
        try {
          cancelIfStale();
          const now = Date.now();
          if (!(await isWindowFocused()) && awaySinceRef.current === null) {
            awaySinceRef.current = now;
          }
          if (argsRef.current.generationRef.current) return;
          const gates = buildGates(now);
          const kind = shouldFollowUp(gates)
            ? "follow-up"
            : shouldFireRandom(gates)
              ? "random"
              : null;
          if (kind) {
            lastProactiveAtRef.current = now;
            void startGeneration(kind);
          }
        } catch (error) {
          console.error("Ошибка планировщика проактивности", error);
        } finally {
          ticking = false;
        }
      })();
    }, TICK_MS);

    return () => {
      disposed = true;
      clearInterval(timer);
      unlisten?.();
      controllerRef.current?.abort();
      if (argsRef.current.generationRef.current?.requestId === requestIdRef.current) {
        argsRef.current.generationRef.current = null;
      }
      controllerRef.current = null;
      if (busyRef.current) {
        busyRef.current = false;
        argsRef.current.setGenerating(false);
      }
    };
  }, []);

  const noteInteraction = () => {
    lastInteractionAtRef.current = Date.now();
  };

  return { noteInteraction };
}
