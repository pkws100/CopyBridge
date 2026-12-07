import { translations } from "./translations.js?v=14";

const storageKey = "copybridge.language";

const supportedLanguages = Object.keys(translations);
const languagePaths = {de: "/de/", en: "/en/"};

function initialLanguage() {
  const routeLanguage = supportedLanguages.find(language => languagePaths[language] === location.pathname);
  if (routeLanguage) return routeLanguage;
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
  const url = new URL(location.href);
  const languagePath = languagePaths[nextLanguage];
  if ((url.pathname === "/" || Object.values(languagePaths).includes(url.pathname)) && url.pathname !== languagePath) {
    url.pathname = languagePath;
    history.replaceState(history.state, "", url);
  }
  try {
    localStorage.setItem(storageKey, language);
  } catch {
    // Keep the new language for this page.
  }
}

export function translate(key) {
  return translations[language][key];
}
