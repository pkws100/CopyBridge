const storageKey = "copybridge.language";

const translations = {
  de: {
    pageTitle: "CopyBridge – Text zwischen Geräten senden",
    chooseLanguage: "Sprache wählen",
    themeLabel: "Design",
    themeSystem: "System",
    themeLight: "Hell",
    themeDark: "Dunkel",
    entryHeading: "Text zwischen Geräten senden",
    tutorialLink: "Tutorial ansehen",
    tutorialUrl: "/de/tutorial/",
    intro: "Sende Texte oder Links zwischen bis zu vier Geräten. Starte eine Sitzung. Auf weiteren Geräten kannst du per QR-Code oder Einmalcode beitreten.",
    createHeading: "Neue Sitzung",
    createHelp: "Erzeuge den Code für dein zweites Gerät.",
    start: "Sitzung starten",
    join: "Beitreten",
    codeLabel: "Einmalcode vom anderen Gerät",
    codePlaceholder: "ABCD EFGH",
    roomHeading: "Deine Sitzung",
    inviteHeading: "Einmalcode",
    inviteHelp: "Scanne den QR-Code am anderen Gerät oder gib dort den Einmalcode ein.",
    inviteMore: "Weiteres Gerät einladen",
    inviteQrLabel: "QR-Code zum Beitreten",
    inviteRemaining: "Noch {seconds} s gültig.",
    sendAudience: "Dein Text geht an alle anderen verbundenen Geräte.",
    draftLabel: "Dein Text",
    draftPlaceholder: "Text schreiben oder einfügen",
    receivedLabel: "Zuletzt empfangen",
    receivedPlaceholder: "Empfangener Text erscheint hier",
    send: "Senden",
    copy: "Kopieren",
    end: "Sitzung für alle beenden",
    footerRetention: "Der Server löscht Sitzungsinhalte beim Beenden, spätestens zehn Minuten nach Sitzungsstart. Kopierter Text bleibt auf deinem Gerät.",
    footerTransport: "HTTPS schützt die Übertragung. Der Server kann den Text lesen. Sende keine Passwörter oder privaten Schlüssel.",
    termsBannerLabel: "Vor der Nutzung",
    termsBannerText: "Bitte lies und bestätige die Nutzungsbedingungen, um CopyBridge zu nutzen.",
    termsAccept: "Nutzungsbedingungen bestätigen",
    termsLink: "Nutzungsbedingungen",
    termsUrl: "/de/nutzungsbedingungen/",
    legalNavLabel: "Rechtliche Informationen",
    privacyPageLink: "Datenschutzerklärung",
    privacyPageUrl: "/de/datenschutz/",
    termsStorage: "Die Bestätigung gilt für diese geöffnete Seite. Nach dem Neuladen ist eine erneute Bestätigung nötig.",
    termsInviteWaiting: "Bestätige die Nutzungsbedingungen, um der Sitzung beizutreten.",
    installApp: "App installieren",
    installHelp: "Zum Home-Bildschirm hinzufügen",
    installIos: "iPhone und iPad: Öffne CopyBridge in Safari. Wähle im Teilen-Menü „Zu Home-Bildschirm hinzufügen“. Aktiviere „Als Web-App öffnen“, falls diese Option erscheint.",
    installAndroid: "Android: Öffne das Menü in Chrome und wähle „App installieren“ oder „Zum Startbildschirm hinzufügen“.",
    privacyHeading: "Datenschutz auf einen Blick",
    privacyService: "CopyBridge verarbeitet Texte und Sitzungsdaten zum Übertragen zwischen Geräten. Zur Missbrauchsabwehr verwenden wir kurzlebige Anfragelimits mit pseudonymisierten Verbindungsdaten.",
    privacyDevice: "Dein Browser speichert die von dir gewählte Sprache und ein ausdrücklich gewähltes helles oder dunkles Design. Beim Start als Web-App kann er Symbole, Stylesheets und Skripte zwischenspeichern. Texte, Einmalcodes und Sitzungstokens werden dabei nicht zwischengespeichert.",
    legalNotice: "Impressum",
    legalNoticeUrl: "https://pow24.org/de/impressum/",
    connectionWaiting: "Wartet auf Beitritt",
    connectionPaired: "Verbunden",
    connectionGroup: "{count} Geräte verbunden",
    deadline: "Endet um {time}.",
    waitingForOtherDevice: "Warte auf das zweite Gerät.",
    devicesConnected: "Geräte sind verbunden.",
    invalidInvite: "Ungültiger Einmalcode. Prüfe die acht Zeichen.",
    inviteReady: "Die Einladung ist bereit.",
    inviteFailed: "Einladung konnte nicht erstellt werden. Bitte erneut versuchen.",
    inviteExpired: "Die Einladung ist abgelaufen.",
    additionalDeviceJoined: "Ein weiteres Gerät ist beigetreten.",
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
    themeLabel: "Theme",
    themeSystem: "System",
    themeLight: "Light",
    themeDark: "Dark",
    entryHeading: "Send text between devices",
    tutorialLink: "Watch tutorial",
    tutorialUrl: "/en/tutorial/",
    intro: "Send text or links between up to four devices. Start a session, then join on your other devices by QR code or one-time code.",
    createHeading: "New session",
    createHelp: "Generate a code for your second device.",
    start: "Start session",
    join: "Join",
    codeLabel: "One-time code from the other device",
    codePlaceholder: "ABCD EFGH",
    roomHeading: "Your session",
    inviteHeading: "One-time code",
    inviteHelp: "Scan the QR code on the other device or enter the one-time code there.",
    inviteMore: "Invite another device",
    inviteQrLabel: "QR code to join",
    inviteRemaining: "Valid for {seconds}s.",
    sendAudience: "Your text goes to all other connected devices.",
    draftLabel: "Your text",
    draftPlaceholder: "Type or paste text",
    receivedLabel: "Last received",
    receivedPlaceholder: "Received text appears here",
    send: "Send",
    copy: "Copy",
    end: "End session for everyone",
    footerRetention: "The server deletes session content when the session ends, no later than ten minutes after it starts. Copied text remains on your device.",
    footerTransport: "HTTPS protects the transfer. The server can read the text. Do not send passwords or private keys.",
    termsBannerLabel: "Before you start",
    termsBannerText: "Please read and accept the terms of use to use CopyBridge.",
    termsAccept: "Accept terms of use",
    termsLink: "Terms of use",
    termsUrl: "/en/terms/",
    legalNavLabel: "Legal information",
    privacyPageLink: "Privacy policy",
    privacyPageUrl: "/en/privacy/",
    termsStorage: "Your acceptance lasts while this page is open. If you reload it, you need to accept again.",
    termsInviteWaiting: "Accept the terms of use to join the session.",
    installApp: "Install app",
    installHelp: "Add to Home Screen",
    installIos: "iPhone and iPad: Open CopyBridge in Safari. In the Share menu, choose “Add to Home Screen”. Turn on “Open as Web App” if available.",
    installAndroid: "Android: Open the menu in Chrome and choose “Install app” or “Add to Home screen”.",
    privacyHeading: "Privacy at a glance",
    privacyService: "CopyBridge processes text and session data to transfer text between devices. To prevent abuse, we apply short-lived request limits using pseudonymized connection data.",
    privacyDevice: "Your browser saves the language you choose and an explicit light or dark theme preference. When you open CopyBridge as a web app, it may cache icons, stylesheets and scripts. That cache contains no text, one-time codes or session tokens.",
    legalNotice: "Legal notice",
    legalNoticeUrl: "https://pow24.org/en/legal-notice/",
    connectionWaiting: "Waiting for a device to join",
    connectionPaired: "Connected",
    connectionGroup: "{count} devices connected",
    deadline: "Ends at {time}.",
    waitingForOtherDevice: "Waiting for the second device.",
    devicesConnected: "Devices are connected.",
    invalidInvite: "Invalid one-time code. Check the eight characters.",
    inviteReady: "The invitation is ready.",
    inviteFailed: "Could not create an invitation. Please try again.",
    inviteExpired: "The invitation expired.",
    additionalDeviceJoined: "Another device has joined.",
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
