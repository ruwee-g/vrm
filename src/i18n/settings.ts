/**
 * Settings-screen dictionary. Kept in a separate module so the main shell
 * dictionary stays readable; both objects are merged into `en` and `ru`.
 */
export const settingsEn = {
  "common.mb": "MB",
  "common.gb": "GB",
  "common.choose": "Choose…",
  "common.back": "Back",
  "common.close": "Close",
  "common.done": "Done",
  "common.cancel": "Cancel",
  "common.delete": "Delete",
  "common.ok": "OK",
  "common.name": "Name",
  "common.clear": "Clear",
  "common.stop": "Stop",
  "common.start": "Start",
  "common.check": "Test",
  "common.upload": "Upload…",
  "common.download": "Download",
  "common.retry": "Retry",
  "common.active": "Active",
  "common.default": "Default",
  "common.add": "Add",
  "common.apply": "Apply",
  "common.loading": "Loading…",
  "common.unnamed": "Untitled",
  "common.error": "Error",
  "common.usage": "{count} pers.",
  "common.token.one": "token",
  "common.token.few": "tokens",
  "common.token.many": "tokens",
  "common.tokenCount": "≈ {count} {unit}",

  "settings.group.length.short": "Short",
  "settings.group.length.normal": "Normal",
  "settings.group.length.detailed": "Detailed",
  "settings.model.mode.local": "Local model",
  "settings.model.mode.api": "API",
  "settings.model.preset.local": "Local server",
  "settings.model.preset.other": "Other",
  "settings.speech.engine.local": "Local Parakeet",
  "settings.speech.quant.q4k.size": "402 MB",
  "settings.speech.quant.q8.size": "674 MB",
  "settings.speech.quant.f16.size": "1.26 GB",
  "settings.tts.mode.auto": "Automatic",
  "settings.tts.mode.manual": "Manual",

  "settings.model.use.title": "Use",
  "settings.model.use.description": "Choose where replies come from.",
  "settings.model.local.title": "Local model",
  "settings.model.local.description": "Files, runner and generation settings.",
  "settings.model.local.gguf": "GGUF file",
  "settings.model.local.noFile": "No model selected",
  "settings.model.local.fileFound": "File found",
  "settings.model.local.fileMissing": "File not found",
  "settings.model.local.context": "Context size",
  "settings.model.local.contextOption": "{size} tokens",
  "settings.model.local.contextOptionOne": "{size} token",
  "settings.model.local.runnerPath": "llama-server path",
  "settings.model.local.runnerPlaceholder": "Select the llama-server binary",
  "settings.model.local.runnerFound": "Binary found",
  "settings.model.local.runnerMissing": "Binary not found",
  "settings.model.local.port": "Port",
  "settings.model.local.portConflict":
    "The LLM port must differ from the TTS and STT ports.",
  "settings.model.local.kvCache": "KV cache",
  "settings.model.local.vision": "Image support (vision)",
  "settings.model.local.visionDescription":
    "Sends screenshots to the local model",
  "settings.model.local.mmproj": "mmproj file (vision projector)",
  "settings.model.local.mmprojPlaceholder": "Select an mmproj file",
  "settings.model.local.mmprojHelper":
    "Passed to llama-server via --mmproj. Reload the model after selecting it.",
  "settings.model.local.reload": "Reload",
  "settings.model.local.load": "Load",
  "settings.model.local.notLoaded": "Model is not loaded",
  "settings.model.local.loading": "Loading model…",
  "settings.model.local.pickGgufTitle": "Choose a GGUF model",
  "settings.model.local.pickGgufFilter": "GGUF models",
  "settings.model.local.pickRunnerTitle": "Choose llama-server",
  "settings.model.local.pickMmprojTitle": "Choose mmproj (vision projector)",
  "settings.model.local.pickMmprojFilter": "Vision models",
  "settings.model.local.baseReadFailed": "Couldn't read the base model",

  "settings.model.local.available": "Available models",
  "settings.model.local.availableModel": "Model",
  "settings.model.local.addModel": "Add model",
  "settings.model.local.addFile": "Add model file",
  "settings.model.local.addModelHint": "Download from the catalog or add your own GGUF file.",
  "settings.model.local.downloadTitle": "Download model",
  "settings.model.local.downloadHint": "Choose a model to download. The list will be curated later. (Downloads temporarily disabled in this alpha build.)",
  "settings.model.local.filters": "Filters",
  "settings.model.local.maxSize": "Size up to",
  "settings.model.local.noModelsMatch": "No models match the selected filters.",
  "settings.model.local.quantization": "Quantization",
  "settings.model.local.totalSize": "Total size",
  "settings.model.local.advancedStub": "Advanced settings will be available here later.",
  "settings.model.local.customPath": "Custom file path",  "settings.model.local.recommended": "Recommended models",
  "settings.model.local.family": "Model family",
  "settings.model.local.allFamilies": "All families",
  "settings.model.local.uncensoredOnly": "Uncensored models",
  "settings.model.local.modelPage": "Model page",
  "settings.model.local.familyPlaceholder": "Choose a model…",
  "settings.model.local.quant": "Quantization",
  "settings.model.local.quantPlaceholder": "Choose a quantization…",
  "settings.model.local.catalogLoading": "Loading model catalog…",
  "settings.model.local.catalogError":
    "Couldn't load the model catalog: {error}",
  "settings.model.local.infoRam": "~{ram} GB RAM",
  "settings.model.local.infoContext": "{size} context",
  "settings.model.local.infoVision": "vision",
  "settings.model.local.infoMultilingual": "multilingual",
  "settings.model.local.tier.compact": "Compact",
  "settings.model.local.tier.balanced": "Balanced",
  "settings.model.local.tier.quality": "Quality",
  "settings.model.local.statusDownloaded": "Downloaded",
  "settings.model.local.statusMissing": "Not downloaded",
  "settings.model.local.statusDamaged": "Damaged",
  "settings.model.local.statusPartial": "Partial download",
  "settings.model.local.statusDownloading": "Downloading {percent}%",
  "settings.model.local.download": "Download a model",
  "settings.model.local.use": "Use",
  "settings.model.local.delete": "Delete",
  "settings.model.local.cancelDownload": "Cancel",
  "settings.model.local.selectedNotice":
    "Model selected. Press Load to start it.",
  "settings.model.local.custom": "Custom GGUF",
  "settings.model.local.mmprojFound":
    "mmproj found next to the model: {file}",
  "settings.model.local.mmprojUse": "Use this mmproj",
  "settings.model.local.chipArchitecture": "architecture: {value}",
  "settings.model.local.chipQuant": "quant: {value}",
  "settings.model.local.chipContext": "{value} context",
  "settings.model.local.chipVision": "vision",
  "settings.model.local.chipSplit": "split {index}/{count}",
  "settings.model.local.runner": "llama-server runner",
  "settings.model.local.runnerMissingStatus": "Runner is not installed",
  "settings.model.local.runnerReady": "Runner is ready",
  "settings.model.local.runnerUnsupported": "Runner is not suitable",
  "settings.model.local.runnerBuild": "build {build}",
  "settings.model.local.runnerInstall": "Install runner",
  "settings.model.local.runnerReinstall": "Reinstall runner",
  "settings.model.local.runnerDownloading": "Downloading runner…",
  "settings.model.local.runnerFlavor": "Windows runner type",
  "settings.model.local.runnerFlavorCpu": "CPU (recommended)",
  "settings.model.local.runnerFlavorCuda": "CUDA 12.4",
  "settings.model.local.runnerFlags": "Supported flags: {flags}",
  "settings.model.local.runnerFlagsNone": "none",
  "settings.model.local.advanced": "Advanced",
  "settings.model.local.contextMode": "Context size",
  "settings.model.local.contextAuto": "Auto (from model)",
  "settings.model.local.contextManual": "Manual",
  "settings.model.local.contextAutoHint":
    "Capped at 16384 tokens; uses the model limit.",
  "settings.model.local.gpuLayers": "GPU layers",
  "settings.model.local.threads": "CPU threads (0 = auto)",
  "settings.model.local.chatTemplate": "Chat template (optional)",
  "settings.model.local.chatTemplatePlaceholder":
    "Leave empty to use the model's template",
  "settings.model.local.reasoning": "Reasoning",
  "settings.model.local.reasoning.off": "Off",
  "settings.model.local.reasoning.low": "Low",
  "settings.model.local.reasoning.medium": "Medium",
  "settings.model.local.reasoning.high": "High",
  "settings.model.local.reasoning.xhigh": "X-High",
  "settings.model.local.sampling.title": "Sampling (chat only)",
  "settings.model.local.sampling.hint": "Applied to chat replies only. Settings are saved per model.",
  "settings.model.local.sampling.temperature": "Temperature",
  "settings.model.local.sampling.topP": "Top P",
  "settings.model.local.sampling.topK": "Top K",
  "settings.model.local.sampling.minP": "Min P",
  "settings.model.local.sampling.repeatPenalty": "Repeat penalty",
  "settings.model.local.sampling.repeatLastN": "Repeat last N",
  "settings.model.local.sampling.presencePenalty": "Presence penalty",
  "settings.model.local.sampling.frequencyPenalty": "Frequency penalty",
  "settings.model.local.sampling.maxTokens": "Max tokens (0 = auto)",
  "settings.model.local.sampling.seed": "Seed (-1 = random)",
  "settings.model.local.sampling.reset": "Reset to default",
  "settings.model.local.sampling.noModel": "Select a local model to configure sampling.",
  "settings.model.api.title": "API connection",
  "settings.model.api.description": "Provider, key and connection test.",
  "settings.model.api.preset": "Preset",
  "settings.model.api.presetPlaceholder": "Choose a provider…",
  "settings.model.api.baseUrlSuffix":
    "The /chat/completions suffix is appended automatically.",
  "settings.model.api.model": "Model",
  "settings.model.api.modelPlaceholder": "Choose from the list…",
  "settings.model.api.key": "API key",
  "settings.model.api.show": "Show",
  "settings.model.api.hide": "Hide",
  "settings.model.api.keyHelper":
    "Local servers can leave the key empty. Stored in settings.json.",
  "settings.model.api.test": "Test connection",
  "settings.model.api.fetchModels": "Fetch models",
  "settings.model.api.vision": "Image support (vision)",
  "settings.model.api.visionDescription":
    "Send screenshots to the model via the API",
  "settings.model.notice.modelsFound": "Models found: {count}",
  "settings.model.notice.noModels": "No models found",
  "settings.model.notice.baseUrlRequired": "Enter the API Base URL",
  "settings.model.notice.modelRequired": "Enter the API model",
  "settings.model.notice.connectionOk": "Connection works: {preview}",
  "settings.model.notice.emptyReply": "empty reply",

  "settings.vrm.title": "Model library",
  "settings.vrm.renameTitle": "Rename model",
  "settings.vrm.preparing": "Preparing preview {done}/{total}…",
  "settings.vrm.builtin": "Base model",
  "settings.vrm.noPreview": "No preview",
  "settings.vrm.rendering": "Rendering…",
  "settings.vrm.empty":
    "Upload VRM files — they will appear here and be available to every character.",
  "settings.vrm.notice.preparing": "Preparing preview {done} of {total}…",
  "settings.vrm.notice.uploadedOne": "Model “{name}” uploaded",
  "settings.vrm.notice.uploadedMany": "Models uploaded: {count}",
  "settings.vrm.notice.nameUnchanged": "Model name unchanged",
  "settings.vrm.notice.renamed": "Model renamed to “{name}”",
  "settings.vrm.notice.deleted": "Model deleted",
  "settings.vrm.confirmDelete":
    "Delete model “{name}”? It will be detached from all characters.",
  "settings.vrm.error.invalidFile": "File is not a VRM model",

  "settings.backgrounds.title": "Background library",
  "settings.backgrounds.empty":
    "Upload an image — it will appear here and be available to every character.",
  "settings.backgrounds.notice.saveFailed":
    "Couldn't save the character backgrounds",
  "settings.backgrounds.notice.added": "Background added to the library",
  "settings.backgrounds.notice.renamed": "Background renamed to “{name}”",
  "settings.backgrounds.notice.deleted": "Background removed from the library",
  "settings.backgrounds.confirmDelete":
    "Delete background “{name}”? It will be detached from all characters.",

  "settings.characters.title": "Characters",
  "settings.characters.description": "Choose a profile to edit.",
  "settings.characters.main.title": "General",
  "settings.characters.main.description":
    "Name, avatar and character behavior.",
  "settings.characters.name": "Name",
  "settings.characters.avatar": "Avatar",
  "settings.characters.realTime": "Real time",
  "settings.characters.realTimeDescription":
    "Adds the current time and time of day to the prompt.",
  "settings.characters.liveModel": "Live model",
  "settings.characters.idle": "Idle activity",
  "settings.characters.idleDescription":
    "Breathing, swaying, random glances and short actions without chat.",
  "settings.characters.intensity": "Intensity",
  "settings.characters.intensity.low": "Low",
  "settings.characters.intensity.medium": "Medium",
  "settings.characters.intensity.high": "High",
  "settings.characters.music": "Dance to music",
  "settings.characters.musicDescription":
    "Uses macOS system audio or the manual music mode from General.",
  "settings.characters.interaction": "React to cursor and clicks",
  "settings.characters.interactionDescription":
    "Looks at the cursor on hover and briefly reacts to clicks on the model.",
  "settings.characters.proactive": "Proactive messages",
  "settings.characters.proactiveDescription":
    "The character can message the chat on its own after a pause.",
  "settings.characters.systemPrompt": "System prompt",
  "settings.characters.systemPromptPlaceholder":
    "General rules for how the character speaks...",
  "settings.characters.systemPromptHelper":
    "Live dialogue only: no action descriptions, narration or AI corporate speak.",
  "settings.characters.descriptionLabel": "Character description",
  "settings.characters.descriptionPlaceholder":
    "Who is this character and what are they like...",
  "settings.characters.examples": "Example messages",
  "settings.characters.examplesPlaceholder":
    "User: hi\n{name}: What's on the agenda today?",
  "settings.characters.examplesHelper":
    "One line per message: “User: ...” or “Character name: ...”. Leave empty to skip examples.",
  "settings.characters.appearance.title": "Appearance",
  "settings.characters.appearance.description":
    "Models and backgrounds for this character.",
  "settings.characters.models": "VRM models",
  "settings.characters.baseModel": "Base model",
  "settings.characters.detachModel": "Detach {name}",
  "settings.characters.chooseModel": "Select",
  "settings.characters.noModels":
    "No pinned models — the base model is used.",
  "settings.characters.availableModels": "Available models",
  "settings.characters.availableBackgrounds": "Available backgrounds",
  "settings.characters.attachModel": "Attach model…",
  "settings.characters.backgrounds": "Backgrounds",
  "settings.characters.defaultBgTitle": "Default grey",
  "settings.characters.grey": "Grey",
  "settings.characters.backgroundFallback": "Background",
  "settings.characters.detachBgAria": "Detach background {name}",
  "settings.characters.detachBgTitle": "Detach background",
  "settings.characters.noBackgrounds":
    "No pinned backgrounds — the default one is used.",
  "settings.characters.attachBg": "Attach background…",
  "settings.characters.activeCharacter": "Active character",
  "settings.characters.inactive": "Inactive",
  "settings.characters.makeActive": "Make active",
  "settings.characters.clearChat": "Clear chat",
  "settings.characters.newName": "New character",
  "settings.characters.fallbackName": "the character",
  "settings.characters.confirmClear":
    "Delete the entire chat history for “{name}”?",
  "settings.characters.confirmDelete":
    "Delete “{name}” permanently? This cannot be undone.",
  "settings.characters.notice.cleared": "Chat history cleared",
  "settings.characters.notice.clearFailed": "Couldn't clear the chat",
  "settings.characters.error.imageRequired": "An image file is required",
  "settings.characters.error.readFailed": "Couldn't read the file",
  "settings.characters.error.avatarFailed": "Couldn't prepare the avatar",
  "settings.characters.error.openFailed": "Couldn't open the image",

  "settings.persona.title": "User profile",
  "settings.persona.description": "Substituted into character prompts.",
  "settings.persona.name": "Name",
  "settings.persona.namePlaceholder": "User",
  "settings.persona.nameHelperPrefix": "Substituted for the tag",
  "settings.persona.nameHelperMiddle": "in prompts. If the name is empty,",
  "settings.persona.descriptionLabel": "Description",
  "settings.persona.descriptionPlaceholder":
    "For example: likes coffee, works as a designer, dislikes loud crowds",
  "settings.persona.descriptionHelper":
    "This information is added to the system message for all characters and conversation participants.",
  "settings.persona.preview": "Substitution example",

  "settings.group.title": "Conversation rules",
  "settings.group.description":
    "Shared settings for a two-character dialogue.",
  "settings.group.rules": "Conversation rules",
  "settings.group.rulesPlaceholder":
    "For example: speak briefly, never answer for the user, use each other's names",
  "settings.group.rulesHelper":
    "Added to the shared prompt of both characters.",
  "settings.group.length": "Reply length",
  "settings.group.reactions": "Reactions in conversation",
  "settings.group.reactionsDescription":
    "Allow characters to send emotions via reaction tags",
  "settings.group.examples": "Example messages in conversation",
  "settings.group.examplesDescription":
    "Use both characters' examples before the conversation history",
  "settings.group.historyDepth": "History depth",
  "settings.group.summaryThreshold": "Summary threshold",
  "settings.group.historyTitle": "Conversation history",
  "settings.group.historyDescription":
    "Saved dialogues between characters.",
  "settings.group.deletedCharacter": "Deleted character",
  "settings.group.messageCount": "{count} msg.",
  "settings.group.empty": "No saved conversations yet.",
  "settings.group.confirmDelete": "Delete this conversation's history?",
  "settings.group.notice.deleted": "Conversation history deleted",
  "settings.group.notice.deleteFailed": "Couldn't delete the conversation",

  "settings.memory.title": "Memory",
  "settings.memory.description":
    "What the character remembers between conversations.",
  "settings.memory.autoTitle": "Remember automatically",
  "settings.memory.autoDescription":
    "Extract durable facts after every few messages",
  "settings.memory.useTitle": "Use memory in replies",
  "settings.memory.useDescription":
    "Add relevant facts to the character's prompt",
  "settings.memory.maxItems": "Maximum records",
  "settings.memory.maxItemsHelper":
    "Older, weaker records are dropped first. Range 20–500.",
  "settings.memory.listTitle": "Saved memories",
  "settings.memory.listDescription":
    "Review, edit and pin what the character remembers. Clearing the chat also clears this list.",
  "settings.memory.character": "Character",
  "settings.memory.count": "{count} of {max} records",
  "settings.memory.empty": "Nothing remembered yet. Talk for a few exchanges.",
  "settings.memory.pinned": "Pinned",
  "settings.memory.pin": "Pin",
  "settings.memory.unpin": "Unpin",
  "settings.memory.forgetAll": "Forget all",
  "settings.memory.confirmForget": "Delete all memories for “{name}”?",
  "settings.memory.saved": "Memory saved",
  "settings.memory.saveFailed": "Couldn't save memory",
  "settings.memory.loadFailed": "Couldn't load memory",
  "settings.memory.deleteFailed": "Couldn't delete memory",
  "settings.memory.forgot": "All memories deleted",
  "settings.memory.scopeUser": "About the user",
  "settings.memory.scopeCharacter": "About the character",
  "settings.memory.scopeRelationship": "Shared history",
  "settings.memory.kindFact": "Fact",
  "settings.memory.kindPreference": "Preference",
  "settings.memory.kindEvent": "Event",

  "settings.speech.mic.title": "Microphone",
  "settings.speech.mic.description":
    "Main speech recognition settings.",
  "settings.speech.mic.label": "Microphone",
  "settings.speech.mic.labelDescription":
    "Enable the microphone button in the main window",
  "settings.speech.engine": "Engine",
  "settings.speech.engineHelperLocal":
    "Recognition runs locally via the built-in CrispASR.",
  "settings.speech.engineHelperWeb":
    "Web Speech may use Apple services and requires network access.",
  "settings.speech.engineLocalUnsupported":
    "Local speech recognition isn't available on this platform yet.",
  "settings.speech.language": "Recognition language",
  "settings.speech.parakeetNote":
    "Parakeet-redux does not support Russian or Japanese. Use Web Speech for those languages.",
  "settings.speech.continuous": "Continuous recognition",
  "settings.speech.continuousDescription":
    "Don't stop after the first phrase",
  "settings.speech.autoSend": "Send immediately",
  "settings.speech.autoSendDescription":
    "On — text goes to the chat; off — it goes to the input field",
  "settings.speech.autoRepeat": "Auto restart",
  "settings.speech.autoRepeatDescription":
    "Restart recognition after a pause or error",
  "settings.speech.showStatus": "Status on model",
  "settings.speech.showStatusDescription":
    "Show microphone state near the character",
  "settings.speech.local.title": "Local model",
  "settings.speech.local.runnerVersion": "Runner version: {version}",
  "settings.speech.local.quant": "Quantization",
  "settings.speech.local.fileFound": "File found: {name}",
  "settings.speech.local.sizeMismatch":
    "File size mismatch: {actual} / {expected}",
  "settings.speech.local.notDownloaded": "Model not downloaded yet",
  "settings.speech.local.download": "Download model",
  "settings.speech.stt.title": "Local STT server",
  "settings.speech.stt.description": "Manage the local server.",
  "settings.speech.stt.startingHint":
    "The server starts on the first microphone press.",
  "settings.speech.stt.port": "Port",
  "settings.speech.stt.portConflict":
    "The STT port must differ from the LLM and TTS ports.",
  "settings.speech.test.title": "Microphone test",
  "settings.speech.test.description":
    "The test does not send text to the chat.",
  "settings.speech.test.hint":
    "Recognized text appears here and is not sent to the chat.",
  "settings.speech.webSpeechNote":
    "Web Speech in the macOS WebView may use Apple services. If access is unavailable, check System Settings → Privacy & Security → Microphone and Speech Recognition.",
  "settings.speech.notice.modelInstalled":
    "Model installed. Local Parakeet enabled.",
  "settings.speech.notice.modelDeleted": "Model deleted",
  "settings.speech.notice.quantChanged":
    "Model version changed. The server will restart the next time the microphone is enabled.",

  "settings.tts.enabled.title": "Reply voiceover",
  "settings.tts.enabled.description":
    "Local TTS on a separate llama-server; models are selected below.",
  "settings.tts.enabled.label": "Reply voiceover",
  "settings.tts.enabled.labelDescription":
    "Voice the character's replies after the local model",
  "settings.tts.mode": "Mode",
  "settings.tts.mode.helper":
    "Auto — speak sentences as the reply arrives. Manual — only via the voice test below.",
  "settings.tts.volume": "Volume",
  "settings.tts.model.title": "Model",
  "settings.tts.model.description":
    "Files are downloaded from Hugging Face. Size includes mmproj.",
  "settings.tts.model.label": "Voiceover model",
  "settings.tts.model.listAria": "Voiceover models",
  "settings.tts.model.selected": "selected",
  "settings.tts.model.damaged": "files damaged ({size})",
  "settings.tts.server.title": "Voiceover server",
  "settings.tts.server.description":
    "Separate llama-server for TTS, independent of the LLM runner.",
  "settings.tts.server.missing":
    "Download a compatible runner (llama.cpp b12774) or choose your own.",
  "settings.tts.server.download": "Download runner",
  "settings.tts.server.reset": "Default",
  "settings.tts.server.old":
    "The selected runner is older than build b12774 and may fail to load TTS models.",
  "settings.tts.params.title": "Selected model options",
  "settings.tts.params.description":
    "Available options depend on the selected model.",
  "settings.tts.language": "Language",
  "settings.tts.language.downloadFirst":
    "Download the model to choose a language.",
  "settings.tts.language.englishOnly":
    "The model speaks English only — no language selection needed.",
  "settings.tts.voice": "Voice",
  "settings.tts.voice.ignored": "ignored with a reference",
  "settings.tts.voice.default": "Default",
  "settings.tts.voice.referenceNote":
    "With a reference, the built-in voice is not sent: the model copies the voice from the file.",
  "settings.tts.voice.loading":
    "Loading voice list from the TTS server…",
  "settings.tts.voice.none":
    "The server returned no voices — the default voice is available.",
  "settings.tts.voice.downloadFirst":
    "Download the model to choose a voice.",
  "settings.tts.voice.noBuiltIn":
    "The model has no built-in voices: a reference or the default voice is used.",
  "settings.tts.reference": "Voice reference",
  "settings.tts.reference.helper":
    "Without a sample, the model's default voice is used. Pick a clean 5–10 s clip: one voice, no music, noise or long pauses.",
  "settings.tts.reference.noClone":
    "The model does not support cloning: the built-in voice is used.",
  "settings.tts.reference.choose": "Choose file…",
  "settings.tts.reference.tooLong":
    "Reference is {seconds} s — Chatterbox Turbo works best with 5–10 s. A longer clip still works but does not improve the voice; use a clean 5–10 s excerpt.",
  "settings.tts.reference.filter": "Reference audio",
  "settings.tts.pauses": "Pause smoothing",
  "settings.tts.pauses.label": "Smooth pauses",
  "settings.tts.pauses.description":
    "Trim Chatterbox's quiet tail and queue the next request while the current reply is playing",
  "settings.tts.pauses.helper":
    "Chatterbox Turbo has no server-side pause option: after each fragment it adds silence and reloads the text. This can only be smoothed on the app side.",
  "settings.tts.pauses.none":
    "This model has no extra silence between fragments — no setting needed.",
  "settings.tts.localServer.title": "Local TTS server",
  "settings.tts.localServer.description": "Starts on the first voiceover.",
  "settings.tts.localServer.hint":
    "The server starts automatically on the first reply.",
  "settings.tts.port": "Port",
  "settings.tts.portConflict":
    "The TTS port must differ from the LLM and STT ports.",
  "settings.tts.test.title": "Voice test",
  "settings.tts.test.description": "The test does not send text to the chat.",
  "settings.tts.notice.installed": "{model} installed.",
  "settings.tts.notice.deleted": "Model {model} deleted.",
  "settings.tts.notice.selected": "Selected model {model}.",
  "settings.tts.notice.runnerInstalled": "TTS runner installed: {version}",
  "settings.tts.notice.runnerDeleted": "TTS runner deleted.",
  "settings.tts.error.start": "Couldn't start the TTS server",
  "settings.tts.runnerPickTitle": "Choose llama-server",
  "settings.tts.model.chatterbox.hint":
    "Voice cloning from WAV/MP3; English.",
  "settings.tts.model.kokoro.hint":
    "54 built-in voices, very fast to start; English.",
  "settings.tts.model.tinyVoca.hint":
    "Tiny ~25 MB model with two voices.",
  "settings.tts.model.qwen.hint":
    "Russian via lang: ru; voice cloning.",
  "settings.tts.model.qwen.languageTag": "EN+RU · 10 languages",
  "settings.tts.model.zonos.hint":
    "43 languages upstream; llama.cpp normalizes 8. Cloning from a reference.",
  "settings.tts.model.zonos.languageTag": "43 languages · EN",
  "settings.tts.badge.downloading": "downloading {percent}%",
  "settings.tts.badge.installed": "downloaded",
  "settings.tts.badge.damaged": "damaged",
  "settings.tts.badge.notDownloaded": "not downloaded",
  "settings.tts.badge.unsupported": "model not supported",
  "settings.tts.badge.unavailable": "unavailable: download the model",
  "settings.tts.badge.available": "available",

  "settings.crop.backgroundAria": "Background crop",
  "settings.crop.backgroundTitle": "Background crop",
  "settings.crop.avatarAria": "Avatar crop",
  "settings.crop.avatarTitle": "Avatar crop",
  "settings.crop.scale": "Scale",
  "vrm.avatarMissing": "No avatar loaded",
  "vrm.resetView": "Reset view",

  "settings.updates.none": "No updates",
  "settings.updates.installed": "Update installed. Restart the app.",
  "updateError.unavailable": "Update is no longer available",
} as const;

export const settingsRu: Record<keyof typeof settingsEn, string> = {
  "common.mb": "МБ",
  "common.gb": "ГБ",
  "common.choose": "Выбрать…",
  "common.back": "Назад",
  "common.close": "Закрыть",
  "common.done": "Готово",
  "common.cancel": "Отмена",
  "common.delete": "Удалить",
  "common.ok": "Ок",
  "common.name": "Имя",
  "common.clear": "Очистить",
  "common.stop": "Остановить",
  "common.start": "Запустить",
  "common.check": "Проверить",
  "common.upload": "Загрузить…",
  "common.download": "Скачать",
  "common.retry": "Повторить",
  "common.active": "Активная",
  "common.default": "По умолчанию",
  "common.add": "Добавить",
  "common.apply": "Применить",
  "common.loading": "Загрузка…",
  "common.unnamed": "Без имени",
  "common.error": "Ошибка",
  "common.usage": "{count} перс.",
  "common.token.one": "токен",
  "common.token.few": "токена",
  "common.token.many": "токенов",
  "common.tokenCount": "≈ {count} {unit}",

  "settings.group.length.short": "Коротко",
  "settings.group.length.normal": "Обычно",
  "settings.group.length.detailed": "Подробно",
  "settings.model.mode.local": "Локальная модель",
  "settings.model.mode.api": "API",
  "settings.model.preset.local": "Локальный сервер",
  "settings.model.preset.other": "Другой",
  "settings.speech.engine.local": "Локальный Parakeet",
  "settings.speech.quant.q4k.size": "402 МБ",
  "settings.speech.quant.q8.size": "674 МБ",
  "settings.speech.quant.f16.size": "1.26 ГБ",
  "settings.tts.mode.auto": "Автоматически",
  "settings.tts.mode.manual": "Вручную",

  "settings.model.use.title": "Использовать",
  "settings.model.use.description": "Выберите источник ответов.",
  "settings.model.local.title": "Локальная модель",
  "settings.model.local.description":
    "Файлы, раннер и параметры генерации.",
  "settings.model.local.gguf": "Файл GGUF",
  "settings.model.local.noFile": "Модель не выбрана",
  "settings.model.local.fileFound": "Файл найден",
  "settings.model.local.fileMissing": "Файл не найден",
  "settings.model.local.context": "Размер контекста",
  "settings.model.local.contextOption": "{size} токенов",
  "settings.model.local.contextOptionOne": "{size} токен",
  "settings.model.local.runnerPath": "Путь к llama-server",
  "settings.model.local.runnerPlaceholder": "Укажите бинарник llama-server",
  "settings.model.local.runnerFound": "Бинарник найден",
  "settings.model.local.runnerMissing": "Бинарник не найден",
  "settings.model.local.port": "Порт",
  "settings.model.local.portConflict":
    "Порт LLM должен отличаться от портов TTS и STT.",
  "settings.model.local.kvCache": "KV-кэш",
  "settings.model.local.vision": "Поддержка изображений (vision)",
  "settings.model.local.visionDescription":
    "Включает отправку скриншотов в локальную модель",
  "settings.model.local.mmproj": "Файл mmproj (vision projector)",
  "settings.model.local.mmprojPlaceholder": "Выберите mmproj-файл",
  "settings.model.local.mmprojHelper":
    "Передаётся llama-server через --mmproj. После выбора перезагрузите модель.",
  "settings.model.local.reload": "Перезагрузить",
  "settings.model.local.load": "Загрузить",
  "settings.model.local.notLoaded": "Модель не загружена",
  "settings.model.local.loading": "Загрузка модели…",
  "settings.model.local.pickGgufTitle": "Выбрать модель GGUF",
  "settings.model.local.pickGgufFilter": "GGUF модели",
  "settings.model.local.pickRunnerTitle": "Выбрать llama-server",
  "settings.model.local.pickMmprojTitle":
    "Выбрать mmproj (vision projector)",
  "settings.model.local.pickMmprojFilter": "Модели зрения",
  "settings.model.local.baseReadFailed":
    "Не удалось прочитать базовую модель",

  "settings.model.local.available": "Доступные модели",
  "settings.model.local.availableModel": "Модель",
  "settings.model.local.addModel": "Добавить модель",
  "settings.model.local.addFile": "Добавить файл модели",
  "settings.model.local.addModelHint": "Скачайте модель из каталога или добавьте свой GGUF-файл.",
  "settings.model.local.downloadTitle": "Скачать модель",
  "settings.model.local.downloadHint": "Выберите модель для скачивания. Список позже будет отобран вручную. (Скачивание временно отключено в этой альфа-сборке.)",
  "settings.model.local.filters": "Фильтры",
  "settings.model.local.maxSize": "Размер до",
  "settings.model.local.noModelsMatch": "Нет моделей под выбранные фильтры.",
  "settings.model.local.quantization": "Квантование",
  "settings.model.local.totalSize": "Итоговый размер",
  "settings.model.local.advancedStub": "Расширенные настройки появятся здесь позже.",
  "settings.model.local.customPath": "Путь к своему файлу",  "settings.model.local.recommended": "Рекомендованные модели",
  "settings.model.local.family": "Семейство моделей",
  "settings.model.local.allFamilies": "Все семейства",
  "settings.model.local.uncensoredOnly": "Uncensored модели",
  "settings.model.local.modelPage": "Страница модели",
  "settings.model.local.familyPlaceholder": "Выберите модель…",
  "settings.model.local.quant": "Квантование",
  "settings.model.local.quantPlaceholder": "Выберите квантование…",
  "settings.model.local.catalogLoading": "Загрузка каталога моделей…",
  "settings.model.local.catalogError":
    "Не удалось загрузить каталог моделей: {error}",
  "settings.model.local.infoRam": "~{ram} ГБ RAM",
  "settings.model.local.infoContext": "контекст {size}",
  "settings.model.local.infoVision": "vision",
  "settings.model.local.infoMultilingual": "мультиязычная",
  "settings.model.local.tier.compact": "Компактный",
  "settings.model.local.tier.balanced": "Сбалансированный",
  "settings.model.local.tier.quality": "Качество",
  "settings.model.local.statusDownloaded": "Скачана",
  "settings.model.local.statusMissing": "Не скачана",
  "settings.model.local.statusDamaged": "Повреждена",
  "settings.model.local.statusPartial": "Частичная загрузка",
  "settings.model.local.statusDownloading": "Загрузка {percent}%",
  "settings.model.local.download": "Скачать модель",
  "settings.model.local.use": "Использовать",
  "settings.model.local.delete": "Удалить",
  "settings.model.local.cancelDownload": "Отмена",
  "settings.model.local.selectedNotice":
    "Модель выбрана. Нажмите «Загрузить», чтобы запустить её.",
  "settings.model.local.custom": "Свой GGUF",
  "settings.model.local.mmprojFound":
    "Рядом с моделью найден mmproj: {file}",
  "settings.model.local.mmprojUse": "Использовать этот mmproj",
  "settings.model.local.chipArchitecture": "архитектура: {value}",
  "settings.model.local.chipQuant": "квант: {value}",
  "settings.model.local.chipContext": "контекст {value}",
  "settings.model.local.chipVision": "vision",
  "settings.model.local.chipSplit": "часть {index}/{count}",
  "settings.model.local.runner": "Раннер llama-server",
  "settings.model.local.runnerMissingStatus": "Раннер не установлен",
  "settings.model.local.runnerReady": "Раннер готов",
  "settings.model.local.runnerUnsupported": "Раннер не подходит",
  "settings.model.local.runnerBuild": "сборка {build}",
  "settings.model.local.runnerInstall": "Установить раннер",
  "settings.model.local.runnerReinstall": "Переустановить раннер",
  "settings.model.local.runnerDownloading": "Загрузка раннера…",
  "settings.model.local.runnerFlavor": "Тип раннера для Windows",
  "settings.model.local.runnerFlavorCpu": "CPU (рекомендуется)",
  "settings.model.local.runnerFlavorCuda": "CUDA 12.4",
  "settings.model.local.runnerFlags": "Поддерживаемые флаги: {flags}",
  "settings.model.local.runnerFlagsNone": "нет",
  "settings.model.local.advanced": "Дополнительно",
  "settings.model.local.contextMode": "Размер контекста",
  "settings.model.local.contextAuto": "Авто (из модели)",
  "settings.model.local.contextManual": "Вручную",
  "settings.model.local.contextAutoHint":
    "До 16384 токенов; ограничивается лимитом модели.",
  "settings.model.local.gpuLayers": "Слоёв на GPU",
  "settings.model.local.threads": "Потоки CPU (0 = авто)",
  "settings.model.local.chatTemplate": "Шаблон чата (опционально)",
  "settings.model.local.chatTemplatePlaceholder":
    "Оставьте пустым, чтобы использовать шаблон модели",
  "settings.model.local.reasoning": "Ризонинг",
  "settings.model.local.reasoning.off": "Выкл",
  "settings.model.local.reasoning.low": "Низкий",
  "settings.model.local.reasoning.medium": "Средний",
  "settings.model.local.reasoning.high": "Высокий",
  "settings.model.local.reasoning.xhigh": "X-High",
  "settings.model.local.sampling.title": "Сэмплинг (только чат)",
  "settings.model.local.sampling.hint": "Применяется только к ответам в чате. Настройки сохраняются отдельно для каждой модели.",
  "settings.model.local.sampling.temperature": "Температура",
  "settings.model.local.sampling.topP": "Top P",
  "settings.model.local.sampling.topK": "Top K",
  "settings.model.local.sampling.minP": "Min P",
  "settings.model.local.sampling.repeatPenalty": "Штраф за повторы",
  "settings.model.local.sampling.repeatLastN": "Повторов за N токенов",
  "settings.model.local.sampling.presencePenalty": "Штраф присутствия",
  "settings.model.local.sampling.frequencyPenalty": "Штраф частоты",
  "settings.model.local.sampling.maxTokens": "Макс. токенов (0 = авто)",
  "settings.model.local.sampling.seed": "Seed (-1 = случайно)",
  "settings.model.local.sampling.reset": "Сбросить по умолчанию",
  "settings.model.local.sampling.noModel": "Выберите локальную модель, чтобы настроить сэмплинг.",
  "settings.model.api.title": "Подключение по API",
  "settings.model.api.description":
    "Провайдер, ключ и проверка соединения.",
  "settings.model.api.preset": "Пресет",
  "settings.model.api.presetPlaceholder": "Выбрать провайдера…",
  "settings.model.api.baseUrlSuffix":
    "Суффикс /chat/completions добавляется автоматически.",
  "settings.model.api.model": "Модель",
  "settings.model.api.modelPlaceholder": "Выбрать из списка…",
  "settings.model.api.key": "API-ключ",
  "settings.model.api.show": "Показать",
  "settings.model.api.hide": "Скрыть",
  "settings.model.api.keyHelper":
    "Для локальных серверов ключ можно оставить пустым. Хранится в settings.json.",
  "settings.model.api.test": "Проверить подключение",
  "settings.model.api.fetchModels": "Получить модели",
  "settings.model.api.vision": "Поддержка изображений (vision)",
  "settings.model.api.visionDescription":
    "Отправлять скриншоты в модель через API",
  "settings.model.notice.modelsFound": "Найдено моделей: {count}",
  "settings.model.notice.noModels": "Модели не найдены",
  "settings.model.notice.baseUrlRequired": "Укажите Base URL API",
  "settings.model.notice.modelRequired": "Укажите модель API",
  "settings.model.notice.connectionOk":
    "Подключение работает: {preview}",
  "settings.model.notice.emptyReply": "пустой ответ",

  "settings.vrm.title": "Библиотека моделей",
  "settings.vrm.renameTitle": "Переименовать модель",
  "settings.vrm.preparing": "Готовим превью {done}/{total}…",
  "settings.vrm.builtin": "Базовая модель",
  "settings.vrm.noPreview": "Нет превью",
  "settings.vrm.rendering": "Рендер…",
  "settings.vrm.empty":
    "Загрузите VRM-файлы — они появятся здесь и будут доступны каждому персонажу.",
  "settings.vrm.notice.preparing": "Готовим превью {done} из {total}…",
  "settings.vrm.notice.uploadedOne": "Модель «{name}» загружена",
  "settings.vrm.notice.uploadedMany": "Загружено моделей: {count}",
  "settings.vrm.notice.nameUnchanged": "Имя модели не изменилось",
  "settings.vrm.notice.renamed": "Модель переименована в «{name}»",
  "settings.vrm.notice.deleted": "Модель удалена",
  "settings.vrm.confirmDelete":
    "Удалить модель «{name}»? Она будет откреплена от всех персонажей.",
  "settings.vrm.error.invalidFile": "Файл не является VRM-моделью",

  "settings.backgrounds.title": "Библиотека фонов",
  "settings.backgrounds.empty":
    "Загрузите изображение — оно появится здесь и будет доступно каждому персонажу.",
  "settings.backgrounds.notice.saveFailed":
    "Не удалось сохранить фоны персонажа",
  "settings.backgrounds.notice.added": "Фон добавлен в библиотеку",
  "settings.backgrounds.notice.renamed": "Фон переименован в «{name}»",
  "settings.backgrounds.notice.deleted": "Фон удалён из библиотеки",
  "settings.backgrounds.confirmDelete":
    "Удалить фон «{name}»? Он будет откреплён от всех персонажей.",

  "settings.characters.title": "Персонажи",
  "settings.characters.description":
    "Выберите профиль для редактирования.",
  "settings.characters.main.title": "Основное",
  "settings.characters.main.description":
    "Имя, аватар и поведение персонажа.",
  "settings.characters.name": "Имя",
  "settings.characters.avatar": "Аватарка",
  "settings.characters.realTime": "Реальное время",
  "settings.characters.realTimeDescription":
    "Добавляет в промпт текущее время и время суток.",
  "settings.characters.liveModel": "Живая модель",
  "settings.characters.idle": "Автономная активность в простое",
  "settings.characters.idleDescription":
    "Дыхание, покачивание, случайный взгляд и короткие действия без чата.",
  "settings.characters.intensity": "Интенсивность",
  "settings.characters.intensity.low": "Тихо",
  "settings.characters.intensity.medium": "Средне",
  "settings.characters.intensity.high": "Активно",
  "settings.characters.music": "Танцевать под музыку",
  "settings.characters.musicDescription":
    "Использует системный звук macOS или ручной режим музыки из раздела «Общее».",
  "settings.characters.interaction": "Реагировать на курсор и клики",
  "settings.characters.interactionDescription":
    "Взгляд при наведении и короткая реакция при клике по модели.",
  "settings.characters.proactive": "Проактивные сообщения",
  "settings.characters.proactiveDescription":
    "Персонаж может сам написать в чат после паузы.",
  "settings.characters.systemPrompt": "Системный промпт",
  "settings.characters.systemPromptPlaceholder":
    "Общие правила речи персонажа...",
  "settings.characters.systemPromptHelper":
    "Только живой диалог: без описаний действий, narration и AI-канцелярита.",
  "settings.characters.descriptionLabel": "Описание персонажа",
  "settings.characters.descriptionPlaceholder":
    "Кто этот персонаж и какой у него характер...",
  "settings.characters.examples": "Примеры сообщений",
  "settings.characters.examplesPlaceholder":
    "Пользователь: привет\n{name}: Что у нас на сегодня?",
  "settings.characters.examplesHelper":
    "По одной реплике на строку: «Пользователь: ...» или «Имя персонажа: ...». Пустое поле — примеры не используются.",
  "settings.characters.appearance.title": "Внешний вид",
  "settings.characters.appearance.description":
    "Модели и фоны этого персонажа.",
  "settings.characters.models": "VRM модели",
  "settings.characters.baseModel": "Базовая модель",
  "settings.characters.detachModel": "Открепить {name}",
  "settings.characters.chooseModel": "Выбрать",
  "settings.characters.noModels":
    "Нет закреплённых моделей — используется базовая.",
  "settings.characters.availableModels": "Доступные модели",
  "settings.characters.availableBackgrounds": "Доступные фоны",
  "settings.characters.attachModel": "Прикрепить модель…",
  "settings.characters.backgrounds": "Фоны",
  "settings.characters.defaultBgTitle": "Стандартный серый",
  "settings.characters.grey": "Серый",
  "settings.characters.backgroundFallback": "Фон",
  "settings.characters.detachBgAria": "Открепить фон {name}",
  "settings.characters.detachBgTitle": "Открепить фон",
  "settings.characters.noBackgrounds":
    "Нет закреплённых фонов — используется стандартный.",
  "settings.characters.attachBg": "Прикрепить фон…",
  "settings.characters.activeCharacter": "Активный персонаж",
  "settings.characters.inactive": "Не активен",
  "settings.characters.makeActive": "Сделать активным",
  "settings.characters.clearChat": "Очистить чат",
  "settings.characters.newName": "Новый персонаж",
  "settings.characters.fallbackName": "персонажа",
  "settings.characters.confirmClear":
    "Полностью удалить историю чата «{name}»?",
  "settings.characters.confirmDelete":
    "Удалить «{name}» навсегда? Это действие нельзя отменить.",
  "settings.characters.notice.cleared": "История чата очищена",
  "settings.characters.notice.clearFailed": "Не удалось очистить чат",
  "settings.characters.error.imageRequired": "Нужен файл изображения",
  "settings.characters.error.readFailed": "Не удалось прочитать файл",
  "settings.characters.error.avatarFailed":
    "Не удалось подготовить аватарку",
  "settings.characters.error.openFailed": "Не удалось открыть изображение",

  "settings.persona.title": "Профиль пользователя",
  "settings.persona.description":
    "Подстановка в промпты персонажей.",
  "settings.persona.name": "Имя",
  "settings.persona.namePlaceholder": "Пользователь",
  "settings.persona.nameHelperPrefix": "Подставляется вместо тега",
  "settings.persona.nameHelperMiddle":
    "в промптах. Если имя пустое, используется",
  "settings.persona.descriptionLabel": "Описание",
  "settings.persona.descriptionPlaceholder":
    "Например: любит кофе, работает дизайнером, не любит громкие компании",
  "settings.persona.descriptionHelper":
    "Эта информация добавляется в системное сообщение всем персонажам и участникам беседы.",
  "settings.persona.preview": "Пример подстановки",

  "settings.group.title": "Правила беседы",
  "settings.group.description":
    "Общие настройки диалога двух персонажей.",
  "settings.group.rules": "Правила беседы",
  "settings.group.rulesPlaceholder":
    "Например: говорите коротко, не отвечайте за пользователя, используйте имена друг друга",
  "settings.group.rulesHelper":
    "Добавляется в общий промпт обоих персонажей.",
  "settings.group.length": "Длина ответов",
  "settings.group.reactions": "Реакции в беседе",
  "settings.group.reactionsDescription":
    "Разрешить персонажам отправлять эмоции через reaction-теги",
  "settings.group.examples": "Примеры сообщений в беседе",
  "settings.group.examplesDescription":
    "Использовать примеры обоих персонажей перед историей беседы",
  "settings.group.historyDepth": "Глубина истории",
  "settings.group.summaryThreshold": "Порог резюмирования",
  "settings.group.historyTitle": "История бесед",
  "settings.group.historyDescription":
    "Сохранённые диалоги между персонажами.",
  "settings.group.deletedCharacter": "Удалённый персонаж",
  "settings.group.messageCount": "{count} сообщ.",
  "settings.group.empty": "Сохранённых бесед пока нет.",
  "settings.group.confirmDelete": "Удалить историю этой беседы?",
  "settings.group.notice.deleted": "История беседы удалена",
  "settings.group.notice.deleteFailed": "Не удалось удалить беседу",

  "settings.memory.title": "Память",
  "settings.memory.description":
    "Что персонаж помнит между разговорами.",
  "settings.memory.autoTitle": "Запоминать автоматически",
  "settings.memory.autoDescription":
    "Извлекать устойчивые факты после нескольких сообщений",
  "settings.memory.useTitle": "Использовать память в ответах",
  "settings.memory.useDescription":
    "Добавлять релевантные факты в промпт персонажа",
  "settings.memory.maxItems": "Максимум записей",
  "settings.memory.maxItemsHelper":
    "Сначала удаляются старые и слабые записи. Диапазон 20–500.",
  "settings.memory.listTitle": "Сохранённая память",
  "settings.memory.listDescription":
    "Просматривайте, редактируйте и закрепляйте то, что помнит персонаж. Очистка чата также очищает этот список.",
  "settings.memory.character": "Персонаж",
  "settings.memory.count": "{count} из {max} записей",
  "settings.memory.empty": "Пока ничего не запомнено. Поговорите несколько обменов.",
  "settings.memory.pinned": "Закреплено",
  "settings.memory.pin": "Закрепить",
  "settings.memory.unpin": "Открепить",
  "settings.memory.forgetAll": "Забыть всё",
  "settings.memory.confirmForget": "Удалить всю память о «{name}»?",
  "settings.memory.saved": "Память сохранена",
  "settings.memory.saveFailed": "Не удалось сохранить память",
  "settings.memory.loadFailed": "Не удалось загрузить память",
  "settings.memory.deleteFailed": "Не удалось удалить память",
  "settings.memory.forgot": "Вся память удалена",
  "settings.memory.scopeUser": "О пользователе",
  "settings.memory.scopeCharacter": "О персонаже",
  "settings.memory.scopeRelationship": "Общая история",
  "settings.memory.kindFact": "Факт",
  "settings.memory.kindPreference": "Предпочтение",
  "settings.memory.kindEvent": "Событие",

  "settings.speech.mic.title": "Микрофон",
  "settings.speech.mic.description":
    "Основные параметры распознавания речи.",
  "settings.speech.mic.label": "Микрофон",
  "settings.speech.mic.labelDescription":
    "Разрешить кнопку микрофона в главном окне",
  "settings.speech.engine": "Движок",
  "settings.speech.engineHelperLocal":
    "Распознавание выполняется локально через встроенный CrispASR.",
  "settings.speech.engineHelperWeb":
    "Web Speech может использовать сервисы Apple и требует доступ к сети.",
  "settings.speech.engineLocalUnsupported":
    "Локальное распознавание речи пока недоступно на этой платформе.",
  "settings.speech.language": "Язык распознавания",
  "settings.speech.parakeetNote":
    "Parakeet-redux не поддерживает русский и японский. Для этих языков остаётся Web Speech.",
  "settings.speech.continuous": "Непрерывное распознавание",
  "settings.speech.continuousDescription":
    "Не останавливаться после первой фразы",
  "settings.speech.autoSend": "Отправлять сразу",
  "settings.speech.autoSendDescription":
    "Включено — текст уходит в чат; выключено — попадает в поле ввода",
  "settings.speech.autoRepeat": "Автоповтор",
  "settings.speech.autoRepeatDescription":
    "Повторять распознавание после паузы или ошибки",
  "settings.speech.showStatus": "Статус на модели",
  "settings.speech.showStatusDescription":
    "Показывать состояние микрофона в области персонажа",
  "settings.speech.local.title": "Локальная модель",
  "settings.speech.local.runnerVersion": "Версия раннера: {version}",
  "settings.speech.local.quant": "Квантование",
  "settings.speech.local.fileFound": "Файл найден: {name}",
  "settings.speech.local.sizeMismatch":
    "Размер файла не совпадает: {actual} / {expected}",
  "settings.speech.local.notDownloaded": "Модель ещё не скачана",
  "settings.speech.local.download": "Скачать модель",
  "settings.speech.stt.title": "Локальный STT-сервер",
  "settings.speech.stt.description": "Управление локальным сервером.",
  "settings.speech.stt.startingHint":
    "Сервер запускается при первом нажатии микрофона.",
  "settings.speech.stt.port": "Порт",
  "settings.speech.stt.portConflict":
    "Порт STT должен отличаться от портов LLM и TTS.",
  "settings.speech.test.title": "Проверка микрофона",
  "settings.speech.test.description":
    "Тест не отправляет текст в чат.",
  "settings.speech.test.hint":
    "Распознанный текст появится здесь и не будет отправлен в чат.",
  "settings.speech.webSpeechNote":
    "Web Speech через WebView macOS может использовать сервисы Apple. Если доступа нет, проверьте Системные настройки → Конфиденциальность и безопасность → Микрофон и Распознавание речи.",
  "settings.speech.notice.modelInstalled":
    "Модель установлена. Включён локальный Parakeet.",
  "settings.speech.notice.modelDeleted": "Модель удалена",
  "settings.speech.notice.quantChanged":
    "Версия модели изменена. Сервер перезапустится при следующем включении микрофона.",

  "settings.tts.enabled.title": "Озвучка ответов",
  "settings.tts.enabled.description":
    "Локальный TTS на отдельном llama-server; модели выбираются ниже.",
  "settings.tts.enabled.label": "Озвучка ответов",
  "settings.tts.enabled.labelDescription":
    "Озвучивать ответы персонажа после локальной модели",
  "settings.tts.mode": "Режим",
  "settings.tts.mode.helper":
    "Авто — говорить предложения по мере получения ответа. Вручную — только через проверку голоса ниже.",
  "settings.tts.volume": "Громкость",
  "settings.tts.model.title": "Модель",
  "settings.tts.model.description":
    "Файлы скачиваются с Hugging Face. Размер указан вместе с mmproj.",
  "settings.tts.model.label": "Модель озвучки",
  "settings.tts.model.listAria": "Модели озвучки",
  "settings.tts.model.selected": "выбрана",
  "settings.tts.model.damaged": "файлы повреждены ({size})",
  "settings.tts.server.title": "Сервер для озвучки",
  "settings.tts.server.description":
    "Отдельный llama-server для TTS, не зависит от раннера LLM.",
  "settings.tts.server.missing":
    "Скачайте совместимый раннер (llama.cpp b12774) или выберите свой.",
  "settings.tts.server.download": "Скачать раннер",
  "settings.tts.server.reset": "По умолчанию",
  "settings.tts.server.old":
    "Выбранный раннер старше сборки b12774 и может не загрузить TTS-модели.",
  "settings.tts.params.title": "Параметры выбранной модели",
  "settings.tts.params.description":
    "Доступность опций зависит от выбранной модели.",
  "settings.tts.language": "Язык",
  "settings.tts.language.downloadFirst":
    "Скачайте модель, чтобы выбрать язык.",
  "settings.tts.language.englishOnly":
    "Модель говорит только по-английски — выбор языка не нужен.",
  "settings.tts.voice": "Голос",
  "settings.tts.voice.ignored": "игнорируется при референсе",
  "settings.tts.voice.default": "По умолчанию",
  "settings.tts.voice.referenceNote":
    "При референсе встроенный голос не отправляется: модель копирует голос из файла.",
  "settings.tts.voice.loading":
    "Загружаю список голосов с TTS-сервера…",
  "settings.tts.voice.none":
    "Сервер не вернул список голосов — доступен голос по умолчанию.",
  "settings.tts.voice.downloadFirst":
    "Скачайте модель, чтобы выбрать голос.",
  "settings.tts.voice.noBuiltIn":
    "У модели нет встроенных голосов: используется референс или голос по умолчанию.",
  "settings.tts.reference": "Референс голоса",
  "settings.tts.reference.helper":
    "Без образца используется голос модели по умолчанию. Возьмите чистый фрагмент 5–10 с: один голос, без музыки, шума и длинных пауз.",
  "settings.tts.reference.noClone":
    "Модель не поддерживает клонирование: используется встроенный голос.",
  "settings.tts.reference.choose": "Выбрать файл…",
  "settings.tts.reference.tooLong":
    "Референс {seconds} с — для Chatterbox Turbo лучше 5–10 с. Более длинный фрагмент работает, но не даёт лучшего голоса; возьмите чистый отрывок 5–10 с.",
  "settings.tts.reference.filter": "Reference audio",
  "settings.tts.pauses": "Сглаживание пауз",
  "settings.tts.pauses.label": "Сглаживать паузы",
  "settings.tts.pauses.description":
    "Убирать тихий хвост Chatterbox и подтягивать следующий запрос, пока играет текущий ответ",
  "settings.tts.pauses.helper":
    "У Chatterbox Turbo нет серверного параметра пауз: после каждого фрагмента он добавляет тишину и заново загружает текст. Здесь можно только сгладить это на стороне приложения.",
  "settings.tts.pauses.none":
    "У этой модели нет лишней тишины между фрагментами — настройка не нужна.",
  "settings.tts.localServer.title": "Локальный TTS-сервер",
  "settings.tts.localServer.description": "Запускается при первой озвучке.",
  "settings.tts.localServer.hint":
    "Сервер запускается автоматически при первом ответе.",
  "settings.tts.port": "Порт",
  "settings.tts.portConflict":
    "Порт TTS должен отличаться от портов LLM и STT.",
  "settings.tts.test.title": "Проверка голоса",
  "settings.tts.test.description": "Тест не отправляет текст в чат.",
  "settings.tts.notice.installed": "{model} установлен.",
  "settings.tts.notice.deleted": "Модель {model} удалена.",
  "settings.tts.notice.selected": "Выбрана модель {model}.",
  "settings.tts.notice.runnerInstalled":
    "TTS-раннер установлен: {version}",
  "settings.tts.notice.runnerDeleted": "TTS-раннер удалён.",
  "settings.tts.error.start": "Не удалось запустить TTS-сервер",
  "settings.tts.runnerPickTitle": "Выбрать llama-server",
  "settings.tts.model.chatterbox.hint":
    "Клонирование голоса по WAV/MP3; английский.",
  "settings.tts.model.kokoro.hint":
    "54 готовых голоса, очень быстрый старт; английский.",
  "settings.tts.model.tinyVoca.hint":
    "Миниатюрная модель ~25 МБ с двумя голосами.",
  "settings.tts.model.qwen.hint":
    "Русский через lang: ru; клонирование голоса.",
  "settings.tts.model.qwen.languageTag": "EN+RU · 10 языков",
  "settings.tts.model.zonos.hint":
    "43 языка upstream; llama.cpp нормализует 8. Клонирование по референсу.",
  "settings.tts.model.zonos.languageTag": "43 языка · EN",
  "settings.tts.badge.downloading": "загружается {percent}%",
  "settings.tts.badge.installed": "скачана",
  "settings.tts.badge.damaged": "повреждена",
  "settings.tts.badge.notDownloaded": "не скачана",
  "settings.tts.badge.unsupported": "модель не поддерживает",
  "settings.tts.badge.unavailable": "недоступно: скачайте модель",
  "settings.tts.badge.available": "доступно",

  "settings.crop.backgroundAria": "Обрезка фона",
  "settings.crop.backgroundTitle": "Обрезка фона",
  "settings.crop.avatarAria": "Обрезка аватарки",
  "settings.crop.avatarTitle": "Обрезка аватарки",
  "settings.crop.scale": "Масштаб",
  "vrm.avatarMissing": "Аватарка не загружена",
  "vrm.resetView": "Сбросить вид",

  "settings.updates.none": "Обновлений нет",
  "settings.updates.installed":
    "Обновление установлено. Перезапустите приложение.",
  "updateError.unavailable": "Обновление больше недоступно",
};
