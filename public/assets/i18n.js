const storageKey = "copybridge.language";

const translations = {
  de: {
    pageTitle: "CopyBridge – Text zwischen Geräten senden",
    chooseLanguage: "Sprache wählen",
    entryHeading: "Text zwischen Geräten senden",
    intro: "Sende Texte oder Links zwischen zwei Geräten. Starte eine Sitzung und gib den Einmalcode am zweiten Gerät ein.",
    createHeading: "Neue Sitzung",
    createHelp: "Erzeuge den Code für dein zweites Gerät.",
    start: "Sitzung starten",
    join: "Beitreten",
    codeLabel: "Einmalcode vom anderen Gerät",
    codePlaceholder: "8 Zeichen",
    roomHeading: "Deine Sitzung",
    inviteHeading: "Einmalcode",
    inviteHelp: "Gib diesen Code am zweiten Gerät ein.",
    draftLabel: "Dein Text",
    draftPlaceholder: "Text schreiben oder einfügen",
    receivedLabel: "Zuletzt empfangen",
    receivedPlaceholder: "Empfangener Text erscheint hier",
    send: "Senden",
    copy: "Kopieren",
    end: "Sitzung beenden",
    footerRetention: "Der Server löscht Sitzungsinhalte beim Beenden, spätestens zehn Minuten nach Sitzungsstart. Kopierter Text bleibt auf deinem Gerät.",
    footerTransport: "HTTPS schützt die Übertragung. Der Server kann den Text lesen. Sende keine Passwörter oder privaten Schlüssel.",
    connectionWaiting: "Wartet auf Beitritt",
    connectionPaired: "Verbunden",
    deadline: "Endet um {time}.",
    waitingForOtherDevice: "Warte auf das zweite Gerät.",
    devicesConnected: "Beide Geräte sind verbunden.",
    received: "Text empfangen.",
    sessionExpired: "Sitzung abgelaufen.",
    sessionEnded: "Sitzung beendet.",
    sessionRevoked: "Sitzung beendet oder abgelaufen.",
    networkInterrupted: "Verbindung unterbrochen. Neuer Versuch läuft.",
    tooManyAttempts: "Zu viele Versuche. Bitte später erneut versuchen.",
    sessionOpenFailed: "Sitzung konnte nicht geöffnet werden. Einmalcode prüfen.",
    messageTooLarge: "Maximal 8192 Byte pro Text.",
    sendLimit: "Sendelimit erreicht.",
    sent: "Text gesendet.",
    sendFailed: "Versand fehlgeschlagen. Unveränderten Text erneut senden.",
    copied: "Kopiert.",
    copyFallback: "Text markiert. Bitte über das Gerätemenü kopieren.",
    endFailed: "Beenden fehlgeschlagen. Bitte erneut versuchen.",
  },
  en: {
    pageTitle: "CopyBridge – Send text between devices",
    chooseLanguage: "Choose language",
    entryHeading: "Send text between devices",
    intro: "Send text or links between two devices. Start a session and enter the one-time code on the second device.",
    createHeading: "New session",
    createHelp: "Generate a code for your second device.",
    start: "Start session",
    join: "Join",
    codeLabel: "One-time code from the other device",
    codePlaceholder: "8 characters",
    roomHeading: "Your session",
    inviteHeading: "One-time code",
    inviteHelp: "Enter this code on your second device.",
    draftLabel: "Your text",
    draftPlaceholder: "Type or paste text",
    receivedLabel: "Last received",
    receivedPlaceholder: "Received text appears here",
    send: "Send",
    copy: "Copy",
    end: "End session",
    footerRetention: "The server deletes session content when the session ends, no later than ten minutes after it starts. Copied text remains on your device.",
    footerTransport: "HTTPS protects the transfer. The server can read the text. Do not send passwords or private keys.",
    connectionWaiting: "Waiting for a device to join",
    connectionPaired: "Connected",
    deadline: "Ends at {time}.",
    waitingForOtherDevice: "Waiting for the second device.",
    devicesConnected: "Both devices are connected.",
    received: "Text received.",
    sessionExpired: "Session expired.",
    sessionEnded: "Session ended.",
    sessionRevoked: "Session ended or expired.",
    networkInterrupted: "Connection interrupted. Retrying.",
    tooManyAttempts: "Too many attempts. Please try again later.",
    sessionOpenFailed: "Could not open the session. Check the one-time code.",
    messageTooLarge: "Maximum 8,192 bytes per text.",
    sendLimit: "Send limit reached.",
    sent: "Text sent.",
    sendFailed: "Could not send. Try again with the same text.",
    copied: "Copied.",
    copyFallback: "Text selected. Copy it using your device menu.",
    endFailed: "Could not end the session. Please try again.",
  },
};

const supportedLanguages = Object.keys(translations);

function initialLanguage() {
  try {
    const saved = localStorage.getItem(storageKey);
    if (supportedLanguages.includes(saved)) return saved;
  } catch {
    // Language selection also works without storage.
  }

  for (const preference of [...(navigator.languages ?? []), navigator.language]) {
    const language = preference?.toLowerCase().split("-")[0];
    if (supportedLanguages.includes(language)) return language;
  }
  return "en";
}

let language = initialLanguage();

export function getLanguage() {
  return language;
}

export function setLanguage(nextLanguage) {
  if (!supportedLanguages.includes(nextLanguage)) return;
  language = nextLanguage;
  try {
    localStorage.setItem(storageKey, language);
  } catch {
    // Keep the new language for this page.
  }
}

export function translate(key) {
  return translations[language][key];
}
