import type { TranslationKey } from "./en";
import { settingsRu } from "./settings";

export const ru: Record<TranslationKey, string> = {
  ...settingsRu,
  "common.character": "Персонаж",
  "common.background": "Фон",
  "background.newName": "Новый фон",
  "background.defaultName": "Фон {index}",

  "nav.chat": "Чат",
  "nav.group": "Беседа",
  "nav.screen": "Поделиться экраном",
  "nav.bg": "Фон",
  "nav.scene": "Сцена",
  "nav.reactions": "Эмоции",
  "nav.mic": "Микрофон",
  "nav.view": "Редактировать вид",
  "nav.display": "Режим отображения",
  "nav.user": "Персонажи",
  "nav.outfit": "Одежда",
  "nav.settings": "Настройки",
  "nav.power": "Питание модели",
  "nav.showMenu": "Показать меню",
  "nav.hideMenu": "Скрыть меню",

  "viewMode.default": "Обычный",
  "viewMode.overlay": "Поверх экрана",
  "viewMode.fullscreen": "Фулскрин",

  "reaction.happy": "Радость",
  "reaction.surprised": "Удивление",
  "reaction.sad": "Грусть",
  "reaction.angry": "Злость",
  "reaction.smug": "Ухмылка",
  "reaction.greeting": "Приветствие",
  "reaction.wave": "Машет",
  "reaction.peace": "Мир / победа",
  "reaction.show": "Показывает себя",
  "reaction.model": "Модельная поза",
  "reaction.spin": "Крутится",
  "reaction.shoot": "Выстрел",
  "reaction.think": "Задумчивость",
  "reaction.neutral": "Нейтрально",
  "reaction.disagree": "Несогласие",
  "reaction.notice": "Интерес",
  "reaction.curiosity": "Любопытство",
  "reaction.embarrassed": "Смущение",
  "reaction.gratitude": "Благодарность",
  "reaction.optimism": "Оптимизм",
  "reaction.pride": "Гордость",
  "reaction.relief": "Облегчение",
  "reaction.close": "Закрыть панель эмоций",
  "reaction.hint":
    "Нажми эмоцию, чтобы посмотреть анимацию. В чате сообщения не добавляются.",

  "panel.closeBackgrounds": "Закрыть панель фонов",
  "panel.addBackground": "Добавить фон",
  "panel.defaultColor": "Стандартный цвет",
  "panel.unpinBackground": "Открепить фон",
  "panel.closeModels": "Закрыть выбор модели",
  "panel.closeCharacters": "Закрыть список персонажей",
  "panel.manageCharacters": "Управление персонажами",
  "panel.closeGroup": "Закрыть выбор беседы",
  "panel.closeScenes": "Закрыть выбор сцены",
  "panel.sceneHint": "Сцена и время задают настроение и промпт. «Дома» оставляет ваш фон.",
  "scene.home": "Дома",
  "scene.messenger": "Переписка",
  "scene.cafe": "Кафе",
  "scene.park": "Парк",
  "scene.city": "Город",
  "scene.beach": "Пляж",
  "scene.train": "Поезд",
  "scene.time.morning": "Утро",
  "scene.time.day": "День",
  "scene.time.evening": "Вечер",
  "scene.time.night": "Ночь",
  "panel.endGroup": "Завершить беседу",
  "panel.groupHint":
    "Выбери второго персонажа — он появится справа от чата.",
  "panel.baseModel": "Базовая модель",
  "panel.noBackgrounds":
    "Закрепите фоны в настройках персонажа или добавьте новый через «+».",
  "panel.noModels": "Закрепите модели для персонажа в настройках.",
  "panel.configureModels": "Настроить модели…",
  "panel.backgroundSaveFailed": "Не удалось сохранить фон",

  "crop.title": "Обрезка фона",
  "crop.scale": "Масштаб",
  "crop.cancel": "Отмена",
  "crop.apply": "Применить",

  "power.mode.api": "API",
  "power.mode.local": "Локальный ИИ",
  "power.status.apiOn": "API работает",
  "power.status.apiOff": "API выключен",
  "power.status.apiUnconfigured": "API не настроен",
  "power.status.localOn": "Локальный ИИ работает",
  "power.status.localOff": "Локальный ИИ выключен",
  "power.status.localStarting": "Локальный ИИ загружается…",
  "power.status.localStopping": "Локальный ИИ выключается…",
  "power.status.localError": "Ошибка локального ИИ",
  "power.enableLocal": "Включить локальный ИИ",
  "power.disableLocal": "Выключить локальный ИИ",
  "power.quit": "Закрыть приложение",

  "resize.windowHeight": "Изменить высоту окна",
  "resize.chatWidth": "Изменить ширину чата",

  "chat.openFullSize": "Открыть полный размер",
  "chat.pending": "Ожидает ответа",
  "chat.thinking": "думает",
  "chat.message": "Сообщение",
  "chat.placeholder": "Написать сообщение...",
  "chat.send": "Отправить сообщение",
  "chat.screenshotAlt": "Скриншот экрана",
  "chat.savedOffline":
    "Модель выключена — сообщение сохранено и будет отправлено после включения.",
  "chat.recognizedText": "Распознанный текст добавлен в поле ввода",
  "chat.noGroupCharacters": "Персонажи беседы не найдены",
  "chat.noCharacter": "Персонаж не найден",
  "chat.apiNotConfigured": "Укажите Base URL и модель API в настройках",
  "chat.replyFailed": "Не удалось получить ответ: {detail}",
  "llmError.missingConfig": "Укажите Base URL и модель API в настройках",
  "llmError.cancelled": "Запрос отменён",
  "llmError.emptyResponse": "Модель вернула пустой ответ",
  "chat.modelStartFailed": "Не удалось запустить модель",
  "chat.modelStopFailed": "Не удалось выключить модель",
  "chat.ttsStartFailed": "Не удалось запустить TTS-сервер",
  "chat.screenshotReadFailed": "Не удалось прочитать снимок экрана",
  "chat.screenshotProcessFailed": "Не удалось обработать снимок экрана",

  "quickReply.title": "Быстрый ответ",
  "quickReply.replyTo": "Ответ для {name}",
  "quickReply.placeholder": "Быстрый ответ...",
  "quickReply.send": "Отправить",
  "quickReply.openChat": "Открыть чат",
  "quickReply.close": "Закрыть",

  "speech.micStarting": "микрофон...",
  "speech.micListening": "слушаю",
  "speech.micError": "ошибка микрофона",
  "speech.micDisabled": "Микрофон отключён в настройках",

  "speechError.webSpeech.noSpeech": "Речь не распознана, попробуйте ещё раз",
  "speechError.webSpeech.aborted": "Распознавание прервано",
  "speechError.webSpeech.audioCapture": "Микрофон не найден или недоступен",
  "speechError.webSpeech.network": "Ошибка сети распознавания речи",
  "speechError.webSpeech.notAllowed":
    "Разрешите доступ к микрофону и распознаванию речи",
  "speechError.webSpeech.serviceNotAllowed":
    "Система запретила распознавание речи",
  "speechError.webSpeech.badGrammar": "Ошибка распознавания речи",
  "speechError.webSpeech.languageNotSupported":
    "Выбранный язык не поддерживается",
  "speechError.webSpeech.generic": "Ошибка распознавания: {code}",
  "speechError.local.sttFailed": "Не удалось запустить локальный STT",
  "speechError.local.noSpeech": "Речь не распознана, попробуйте ещё раз",
  "speechError.local.unavailable":
    "Распознавание речи недоступно в этом окне",
  "speechError.local.platformUnsupported":
    "Локальное распознавание речи пока недоступно на этой платформе",
  "speechError.local.startFailed": "Не удалось запустить распознавание речи",
  "speechError.capture.permission":
    "Разрешите доступ к микрофону в настройках системы",
  "speechError.capture.missing": "Микрофон не найден",
  "speechError.capture.busy": "Микрофон занят другим приложением",
  "speechError.capture.failed": "Не удалось записать речь",

  "settings.title": "Настройки",
  "settings.navAria": "Разделы настроек",
  "settings.dataFolder": "Папка данных",
  "settings.dataFolderTitle": "Открыть папку с данными приложения",
  "settings.dataFolderError": "Не удалось открыть папку",
  "settings.version": "Версия {version}",
  "settings.versionLoading": "Версия …",
  "settings.sectionHeader.model": "Локальный ИИ",

  "settings.nav.general": "Общее",
  "settings.nav.generalDescription":
    "Внешний вид, запуск и поведение приложения.",
  "settings.nav.model": "Локальный ИИ",
  "settings.nav.modelDescription": "Локальная модель и параметры генерации.",
  "settings.nav.api": "API",
  "settings.nav.apiDescription": "Подключение по OpenAI-совместимому API.",
  "settings.nav.vrm": "3D-модели",
  "settings.nav.vrmDescription":
    "Библиотека моделей. Загружайте сколько угодно и закрепляйте за персонажами.",
  "settings.nav.backgrounds": "Фоны",
  "settings.nav.backgroundsDescription":
    "Общая библиотека фонов. Закрепляйте их за персонажами в разделе «Персонажи».",
  "settings.nav.characters": "Персонажи",
  "settings.nav.charactersDescription": "Профили, модели, фоны и промпты.",
  "settings.nav.persona": "Персона",
  "settings.nav.personaDescription":
    "Как приложение обращается к вам в диалоге.",
  "settings.nav.group": "Беседа",
  "settings.nav.groupDescription":
    "Правила совместного диалога двух персонажей.",
  "settings.nav.memory": "ИИ-память",
  "settings.nav.memoryDescription":
    "Долговременные факты о вас и каждом персонаже.",
  "settings.nav.speech": "Речь в текст",
  "settings.nav.speechDescription":
    "Микрофон, движки распознавания и проверка.",
  "settings.nav.tts": "Озвучка",
  "settings.nav.ttsDescription":
    "Локальный Chatterbox Turbo и голос по образцу.",

  "settings.badge.parakeetReady": "Parakeet готов",
  "settings.badge.parakeetUnavailable": "Parakeet недоступен",
  "settings.badge.webSpeechReady": "Web Speech доступен",
  "settings.badge.webSpeechUnavailable": "Web Speech недоступен",

  "settings.general.updates.title": "Обновления",
  "settings.general.updates.currentVersion": "Текущая версия: {version}",
  "settings.general.updates.check": "Проверить",
  "settings.general.updates.available": "Доступна версия {version}",
  "settings.general.updates.upToDate": "У вас актуальная версия.",
  "settings.general.updates.install": "Скачать и установить",

  "settings.general.appearance.title": "Внешний вид",
  "settings.general.appearance.description":
    "Чат, навбар и поведение модели.",
  "settings.general.language.label": "Язык интерфейса",
  "settings.general.language.helper":
    "Применяется ко всему интерфейсу во всех окнах. Язык персонажей и речи не меняется.",
  "settings.general.theme.label": "Тема",
  "settings.general.theme.light": "Светлая",
  "settings.general.theme.dark": "Тёмная",
  "settings.general.theme.helper":
    "Светлая тема используется по умолчанию. Выбор применяется ко всем окнам.",
  "settings.general.chatAppearance.label": "Внешний вид чата",
  "settings.general.chatAppearance.default": "Дефолт",
  "settings.general.chatAppearance.glass": "Стекло",
  "settings.general.chatAppearance.bubbles": "Только баблы",
  "settings.general.chatAppearance.helper":
    "Дефолт — белая карточка чата. Стекло — полупрозрачная карточка с размытием. Только баблы — прозрачная область, видны сообщения и поле ввода.",
  "settings.general.navbarVisibility.label": "Видимость навбара",
  "settings.general.navbarVisibility.always": "Всегда",
  "settings.general.navbarVisibility.hover": "По ховеру",
  "settings.general.navbarVisibility.hidden": "Скрыть",
  "settings.general.navbarVisibility.helper":
    "Всегда — navbar виден постоянно. По ховеру — появляется при движении мыши и скрывается через 15 секунд. Скрыть — открывается кнопкой «три точки», скрывается через 35 секунд или при уходе курсора.",
  "settings.general.navbarButtons.label": "Кнопки навбара",
  "settings.general.navbarButtons.locked": "всегда",
  "settings.general.navbarButtons.helper":
    "Чат, настройки и питание модели остаются доступными всегда.",
  "settings.general.systemAudio.label": "Танцевать по системному звуку",
  "settings.general.systemAudio.description":
    "Слушает звук других приложений через macOS и включает танец только при устойчивом ритме. Видео не записывается.",
  "settings.general.systemAudio.error":
    "Ошибка: {error}. Возможно, нужно разрешить «Запись экрана» в настройках macOS и перезапустить приложение.",
  "settings.general.systemAudio.notReceiving":
    "Подключено, но звук не поступает. Проверьте разрешение «Запись экрана и системного звука» в настройках macOS.",
  "settings.general.systemAudio.connected":
    "Слушает системный звук (чанков: {chunks}).",
  "settings.general.systemAudio.connecting": "Подключение к системному звуку…",
  "settings.general.systemAudio.unsupported":
    "Захват системного звука пока недоступен на этой платформе.",
  "settings.general.manualMusic.label": "Ручной режим музыки",
  "settings.general.manualMusic.description":
    "Принудительно включает танцевальное состояние для живой модели. Полезно для проверки анимации.",
  "settings.general.notifications.title": "Уведомления",
  "settings.general.notifications.description":
    "Системные оповещения, когда персонаж пишет, а приложение свёрнуто.",
  "settings.general.notifications.statusGranted": "Разрешены",
  "settings.general.notifications.statusDenied": "Заблокированы в системе",
  "settings.general.notifications.statusPrompt": "Ещё не разрешены",
  "settings.general.notifications.statusUnsupported": "Недоступны",
  "settings.general.notifications.enable": "Разрешить уведомления",
  "settings.general.notifications.test": "Отправить тест",
  "settings.general.notifications.helper":
    "Используются для проактивных сообщений персонажей. Если уведомления не приходят, проверьте разрешение приложения в настройках системы.",
  "settings.general.notifications.deniedHint":
    "Уведомления заблокированы. Разрешите их для приложения в настройках системы и попробуйте снова.",
  "settings.general.notifications.unsupportedHint":
    "Уведомления недоступны в этой системе.",
  "settings.general.notifications.testTitle": "VRM",
  "settings.general.notifications.testBody": "Уведомления работают.",
  "settings.general.notifications.testSent": "Тестовое уведомление отправлено.",
  "settings.general.notifications.testFailed":
    "Не удалось отправить тестовое уведомление. Проверьте разрешение в системе.",
  "settings.general.startup.title": "Параметры запуска",
  "settings.general.startup.description":
    "Что происходит при старте приложения.",
  "settings.general.startup.launchAtLogin.label":
    "Запускать при старте системы",
  "settings.general.startup.launchAtLogin.description":
    "Регистрирует приложение в автозапуске macOS",
  "settings.general.startup.startWithChat.label":
    "Запускать с открытым чатом",
  "settings.general.startup.startWithChat.description":
    "Сразу показывает панель чата",
  "settings.general.startup.startWithModel.label": "Запускать с 3д моделью",
  "settings.general.startup.startWithModel.description":
    "То же, что запуск без ИИ: жёлтая кнопка питания",
  "settings.general.startup.startLocalModel.label":
    "Запускать локальную модель при старте приложения",
  "settings.general.startup.startLocalModel.description":
    "Загружает GGUF локальным раннером (взаимоисключающе с «3д моделью»)",
};
