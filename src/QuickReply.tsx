import { useEffect, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { applyTheme, isTheme, listenThemeChanges } from "./theme";
import { readSettings } from "./store";
import { useT } from "./uiLanguage";
import {
  listenQuickReplyOpen,
  openQuickReplyChat,
  readQuickReplyPayload,
  submitQuickReply,
  type QuickReplyPayload,
} from "./quickReplyWindow";

export default function QuickReply() {
  const t = useT();
  const [payload, setPayload] = useState<QuickReplyPayload | null>(() =>
    readQuickReplyPayload(),
  );
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const closingRef = useRef(false);

  const close = () => {
    if (closingRef.current) return;
    closingRef.current = true;
    void getCurrentWindow()
      .close()
      .catch(() => {
        closingRef.current = false;
      });
  };

  useEffect(() => {
    void readSettings()
      .then((settings) =>
        applyTheme(isTheme(settings.theme) ? settings.theme : "light"),
      )
      .catch(() => {});
    let disposed = false;
    let unlisten: (() => void) | null = null;
    void listenThemeChanges((theme) => {
      if (!disposed) applyTheme(theme);
    })
      .then((fn) => {
        if (disposed) fn();
        else unlisten = fn;
      })
      .catch(() => {});
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | null = null;
    void listenQuickReplyOpen((next) => {
      if (disposed) return;
      setPayload(next);
      setText("");
      setBusy(false);
      window.requestAnimationFrame(() => inputRef.current?.focus());
    })
      .then((fn) => {
        if (disposed) fn();
        else unlisten = fn;
      })
      .catch((error) =>
        console.error("Не удалось слушать быстрый ответ", error),
      );
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    window.requestAnimationFrame(() => inputRef.current?.focus());
  }, [payload]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const send = async () => {
    const trimmed = text.trim();
    if (!trimmed || !payload || busy) return;
    setBusy(true);
    try {
      await submitQuickReply({
        text: trimmed,
        chatId: payload.chatId,
        characterId: payload.characterId,
      });
      close();
    } catch {
      setBusy(false);
    }
  };

  const openChat = async () => {
    if (!payload) return;
    try {
      await openQuickReplyChat({
        chatId: payload.chatId,
        characterId: payload.characterId,
      });
    } catch {
      // Closing anyway keeps the overlay from getting stuck.
    } finally {
      close();
    }
  };

  if (!payload) return null;

  const name = payload.title.trim();
  const heading = name
    ? t("quickReply.replyTo", { name })
    : t("quickReply.title");

  return (
    <div className="quick-reply">
      <div className="quick-reply-card">
        <div className="quick-reply-head">
          <div className="quick-reply-drag" data-tauri-drag-region>
            <span className="quick-reply-title">{heading}</span>
          </div>
          <button
            type="button"
            className="quick-reply-close"
            aria-label={t("quickReply.close")}
            onClick={close}
          >
            ×
          </button>
        </div>
        {payload.body.trim() && (
          <p className="quick-reply-body">{payload.body}</p>
        )}
        <input
          ref={inputRef}
          className="quick-reply-input"
          value={text}
          placeholder={t("quickReply.placeholder")}
          aria-label={t("quickReply.placeholder")}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (
              event.key === "Enter" &&
              !event.nativeEvent.isComposing
            ) {
              event.preventDefault();
              void send();
            }
          }}
        />
        <div className="quick-reply-actions">
          <button
            type="button"
            className="quick-reply-button is-ghost"
            onClick={() => void openChat()}
          >
            {t("quickReply.openChat")}
          </button>
          <button
            type="button"
            className="quick-reply-button is-primary"
            disabled={busy || !text.trim()}
            onClick={() => void send()}
          >
            {t("quickReply.send")}
          </button>
        </div>
      </div>
    </div>
  );
}
