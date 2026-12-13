import { settingsEn } from "./settings";

export const en = {
  ...settingsEn,
  "common.character": "Character",
  "common.background": "Background",
  "background.newName": "New background",
  "background.defaultName": "Background {index}",

  "nav.chat": "Chat",
  "nav.group": "Conversation",
  "nav.screen": "Share screen",
  "nav.bg": "Background",
  "nav.scene": "Scene",
  "nav.reactions": "Emotions",
  "nav.mic": "Microphone",
  "nav.view": "Edit view",
  "nav.display": "Display mode",
  "nav.user": "Characters",
  "nav.outfit": "Outfit",
  "nav.settings": "Settings",
  "nav.power": "Model power",
  "nav.showMenu": "Show menu",
  "nav.hideMenu": "Hide menu",

  "viewMode.default": "Default",
  "viewMode.overlay": "Overlay",
  "viewMode.fullscreen": "Fullscreen",

  "reaction.happy": "Joy",
  "reaction.surprised": "Surprise",
  "reaction.sad": "Sadness",
  "reaction.angry": "Anger",
  "reaction.smug": "Smirk",
  "reaction.greeting": "Greeting",
  "reaction.wave": "Wave",
  "reaction.peace": "Peace / victory",
  "reaction.show": "Shows off",
  "reaction.model": "Model pose",
  "reaction.spin": "Spin",
  "reaction.shoot": "Finger gun",
  "reaction.think": "Thoughtful",
  "reaction.neutral": "Neutral",
  "reaction.disagree": "Disagreement",
  "reaction.notice": "Interest",
  "reaction.curiosity": "Curiosity",
  "reaction.embarrassed": "Embarrassment",
  "reaction.gratitude": "Gratitude",
  "reaction.optimism": "Optimism",
  "reaction.pride": "Pride",
  "reaction.relief": "Relief",
  "reaction.close": "Close emotions panel",
  "reaction.hint":
    "Tap an emotion to preview the animation. Nothing is added to the chat.",

  "panel.closeBackgrounds": "Close backgrounds panel",
  "panel.addBackground": "Add background",
  "panel.defaultColor": "Default color",
  "panel.unpinBackground": "Unpin background",
  "panel.closeModels": "Close model picker",
  "panel.closeCharacters": "Close character list",
  "panel.manageCharacters": "Manage characters",
  "panel.closeGroup": "Close conversation picker",
  "panel.closeScenes": "Close scene picker",
  "panel.sceneHint": "Scene and time set the mood and prompt. \"At home\" keeps your custom background.",
  "scene.home": "At home",
  "scene.messenger": "Messenger",
  "scene.cafe": "Cafe",
  "scene.park": "Park",
  "scene.city": "City",
  "scene.beach": "Beach",
  "scene.train": "Train",
  "scene.time.morning": "Morning",
  "scene.time.day": "Day",
  "scene.time.evening": "Evening",
  "scene.time.night": "Night",
  "panel.endGroup": "End conversation",
  "panel.groupHint":
    "Pick a second character — they will appear to the right of the chat.",
  "panel.baseModel": "Base model",
  "panel.noBackgrounds":
    "Pin backgrounds in the character settings or add a new one with “+”.",
  "panel.noModels": "Pin models for the character in Settings.",
  "panel.configureModels": "Configure models…",
  "panel.backgroundSaveFailed": "Couldn't save the background",

  "crop.title": "Crop background",
  "crop.scale": "Scale",
  "crop.cancel": "Cancel",
  "crop.apply": "Apply",

  "power.mode.api": "API",
  "power.mode.local": "Local AI",
  "power.status.apiOn": "API is running",
  "power.status.apiOff": "API is disabled",
  "power.status.apiUnconfigured": "API is not configured",
  "power.status.localOn": "Local AI is running",
  "power.status.localOff": "Local AI is off",
  "power.status.localStarting": "Local AI is loading…",
  "power.status.localStopping": "Local AI is stopping…",
  "power.status.localError": "Local AI error",
  "power.enableLocal": "Enable local AI",
  "power.disableLocal": "Disable local AI",
  "power.quit": "Quit app",

  "resize.windowHeight": "Resize window height",
  "resize.chatWidth": "Resize chat width",

  "chat.openFullSize": "Open full size",
  "chat.pending": "Waiting for a reply",
  "chat.thinking": "Thinking",
  "chat.message": "Message",
  "chat.placeholder": "Write a message…",
  "chat.send": "Send message",
  "chat.screenshotAlt": "Screen screenshot",
  "chat.savedOffline":
    "The model is off — your message is saved and will be sent when it is back on.",
  "chat.recognizedText": "Recognized text added to the input field",
  "chat.noGroupCharacters": "Conversation characters not found",
  "chat.noCharacter": "Character not found",
  "chat.apiNotConfigured": "Set the API Base URL and model in Settings",
  "chat.replyFailed": "Couldn't get a reply: {detail}",
  "llmError.missingConfig": "Set the API Base URL and model in settings",
  "llmError.cancelled": "Request cancelled",
  "llmError.emptyResponse": "The model returned an empty response",
  "chat.modelStartFailed": "Couldn't start the model",
  "chat.modelStopFailed": "Couldn't stop the model",
  "chat.ttsStartFailed": "Couldn't start the TTS server",
  "chat.screenshotReadFailed": "Couldn't read the screenshot",
  "chat.screenshotProcessFailed": "Couldn't process the screenshot",

  "quickReply.title": "Quick reply",
  "quickReply.replyTo": "Reply to {name}",
  "quickReply.placeholder": "Quick reply…",
  "quickReply.send": "Send",
  "quickReply.openChat": "Open chat",
  "quickReply.close": "Close",

  "speech.micStarting": "microphone…",
  "speech.micListening": "listening",
  "speech.micError": "microphone error",
  "speech.micDisabled": "Microphone is disabled in Settings",

  "speechError.webSpeech.noSpeech": "Speech was not recognized, try again",
  "speechError.webSpeech.aborted": "Recognition was interrupted",
  "speechError.webSpeech.audioCapture": "Microphone not found or unavailable",
  "speechError.webSpeech.network": "Speech recognition network error",
  "speechError.webSpeech.notAllowed":
    "Allow microphone and speech recognition access",
  "speechError.webSpeech.serviceNotAllowed":
    "The system blocked speech recognition",
  "speechError.webSpeech.badGrammar": "Speech recognition error",
  "speechError.webSpeech.languageNotSupported":
    "The selected language is not supported",
  "speechError.webSpeech.generic": "Speech recognition error: {code}",
  "speechError.local.sttFailed": "Couldn't start local STT",
  "speechError.local.noSpeech": "Speech was not recognized, try again",
  "speechError.local.unavailable":
    "Speech recognition is not available in this window",
  "speechError.local.platformUnsupported":
    "Local speech recognition isn't available on this platform yet",
  "speechError.local.startFailed": "Couldn't start speech recognition",
  "speechError.capture.permission":
    "Allow microphone access in system settings",
  "speechError.capture.missing": "Microphone not found",
  "speechError.capture.busy": "Microphone is busy in another app",
  "speechError.capture.failed": "Couldn't record speech",

  "settings.title": "Settings",
  "settings.navAria": "Settings sections",
  "settings.dataFolder": "Data folder",
  "settings.dataFolderTitle": "Open the app data folder",
  "settings.dataFolderError": "Couldn't open the folder",
  "settings.version": "Version {version}",
  "settings.versionLoading": "Version …",
  "settings.sectionHeader.model": "Local AI",

  "settings.nav.general": "General",
  "settings.nav.generalDescription":
    "Appearance, startup and app behavior.",
  "settings.nav.model": "Local AI",
  "settings.nav.modelDescription": "Local model and generation settings.",
  "settings.nav.api": "API",
  "settings.nav.apiDescription": "OpenAI-compatible connection.",
  "settings.nav.vrm": "3D Models",
  "settings.nav.vrmDescription":
    "Model library. Upload as many as you like and assign them to characters.",
  "settings.nav.backgrounds": "Backgrounds",
  "settings.nav.backgroundsDescription":
    "Shared background library. Assign them to characters in the Characters section.",
  "settings.nav.characters": "Characters",
  "settings.nav.charactersDescription":
    "Profiles, models, backgrounds and prompts.",
  "settings.nav.persona": "Persona",
  "settings.nav.personaDescription":
    "How the app addresses you in conversation.",
  "settings.nav.group": "Conversation",
  "settings.nav.groupDescription":
    "Rules for a two-character conversation.",
  "settings.nav.memory": "AI Memory",
  "settings.nav.memoryDescription":
    "Long-term facts about you and each character.",
  "settings.nav.speech": "Speech to Text",
  "settings.nav.speechDescription":
    "Microphone, recognition engines and testing.",
  "settings.nav.tts": "Voiceover",
  "settings.nav.ttsDescription":
    "Local Chatterbox Turbo and reference-based voice.",

  "settings.badge.parakeetReady": "Parakeet ready",
  "settings.badge.parakeetUnavailable": "Parakeet unavailable",
  "settings.badge.webSpeechReady": "Web Speech available",
  "settings.badge.webSpeechUnavailable": "Web Speech unavailable",

  "settings.general.updates.title": "Updates",
  "settings.general.updates.currentVersion": "Current version: {version}",
  "settings.general.updates.check": "Check",
  "settings.general.updates.available": "Version {version} is available",
  "settings.general.updates.upToDate": "You're up to date.",
  "settings.general.updates.install": "Download and install",

  "settings.general.appearance.title": "Appearance",
  "settings.general.appearance.description":
    "Chat, navbar and model behavior.",
  "settings.general.language.label": "Interface language",
  "settings.general.language.helper":
    "Applies to the whole interface in every window. Character and speech languages stay unchanged.",
  "settings.general.theme.label": "Theme",
  "settings.general.theme.light": "Light",
  "settings.general.theme.dark": "Dark",
  "settings.general.theme.helper":
    "The light theme is the default. The choice applies to all windows.",
  "settings.general.chatAppearance.label": "Chat appearance",
  "settings.general.chatAppearance.default": "Default",
  "settings.general.chatAppearance.glass": "Glass",
  "settings.general.chatAppearance.bubbles": "Bubbles only",
  "settings.general.chatAppearance.helper":
    "Default — a white chat card. Glass — a translucent card with blur. Bubbles only — a transparent area showing messages and the input field.",
  "settings.general.navbarVisibility.label": "Navbar visibility",
  "settings.general.navbarVisibility.always": "Always",
  "settings.general.navbarVisibility.hover": "On hover",
  "settings.general.navbarVisibility.hidden": "Hidden",
  "settings.general.navbarVisibility.helper":
    "Always — the navbar is always visible. On hover — it appears when the mouse moves and hides after 15 seconds. Hidden — it opens with the three-dot button and hides after 35 seconds or when the cursor leaves.",
  "settings.general.navbarButtons.label": "Navbar buttons",
  "settings.general.navbarButtons.locked": "always",
  "settings.general.navbarButtons.helper":
    "Chat, Settings and model power stay available at all times.",
  "settings.general.systemAudio.label": "Dance to system audio",
  "settings.general.systemAudio.description":
    "Listens to audio from other apps through macOS and starts dancing only on a steady beat. No video is recorded.",
  "settings.general.systemAudio.error":
    "Error: {error}. You may need to allow Screen Recording in macOS settings and restart the app.",
  "settings.general.systemAudio.notReceiving":
    "Connected, but no audio is arriving. Check the “Screen & System Audio Recording” permission in macOS settings.",
  "settings.general.systemAudio.connected":
    "Listening to system audio (chunks: {chunks}).",
  "settings.general.systemAudio.connecting": "Connecting to system audio…",
  "settings.general.systemAudio.unsupported":
    "System audio capture isn't available on this platform yet.",
  "settings.general.manualMusic.label": "Manual music mode",
  "settings.general.manualMusic.description":
    "Forces the dancing state for the live model. Useful for checking the animation.",
  "settings.general.notifications.title": "Notifications",
  "settings.general.notifications.description":
    "System alerts when a character writes while the app is in the background.",
  "settings.general.notifications.statusGranted": "Allowed",
  "settings.general.notifications.statusDenied": "Blocked in system settings",
  "settings.general.notifications.statusPrompt": "Not allowed yet",
  "settings.general.notifications.statusUnsupported": "Unavailable",
  "settings.general.notifications.enable": "Allow notifications",
  "settings.general.notifications.test": "Send test",
  "settings.general.notifications.helper":
    "Used for proactive character messages. If alerts do not appear, check this app's permission in the system settings.",
  "settings.general.notifications.deniedHint":
    "Notifications are blocked. Allow them for this app in the system settings, then try again.",
  "settings.general.notifications.unsupportedHint":
    "Notifications are not available on this system.",
  "settings.general.notifications.testTitle": "VRM",
  "settings.general.notifications.testBody": "Notifications are working.",
  "settings.general.notifications.testSent": "Test notification sent.",
  "settings.general.notifications.testFailed":
    "Couldn't send the test notification. Check the system permission.",
  "settings.general.startup.title": "Startup",
  "settings.general.startup.description": "What happens when the app starts.",
  "settings.general.startup.launchAtLogin.label": "Launch at system startup",
  "settings.general.startup.launchAtLogin.description":
    "Registers the app in macOS login items",
  "settings.general.startup.startWithChat.label": "Start with the chat open",
  "settings.general.startup.startWithChat.description":
    "Shows the chat panel right away",
  "settings.general.startup.startWithModel.label": "Start with the 3D model",
  "settings.general.startup.startWithModel.description":
    "Same as starting without AI: the yellow power button",
  "settings.general.startup.startLocalModel.label":
    "Start the local model with the app",
  "settings.general.startup.startLocalModel.description":
    "Loads GGUF with the local runner (mutually exclusive with “3D model”)",
} as const;

export type TranslationKey = keyof typeof en;
