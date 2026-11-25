import React, { useState, useEffect, useCallback } from "react";
import { Locale, translations, TranslationKey } from "./translations";

const STORAGE_KEY = "securedocs_locale";

function getInitialLocale(): Locale {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "en" || saved === "id") return saved;
  } catch {
    // Ignore storage errors
  }
  if (typeof navigator !== "undefined" && navigator.language?.toLowerCase().startsWith("id")) {
    return "id";
  }
  return "en";
}

export function useI18n() {
  const [locale, setLocaleState] = useState<Locale>(getInitialLocale);

  useEffect(() => {
    // Sync from chrome.storage.local if available
    if (typeof chrome !== "undefined" && chrome.storage?.local) {
      chrome.storage.local.get([STORAGE_KEY], (res) => {
        const val = res?.[STORAGE_KEY];
        if (val === "en" || val === "id") {
          setLocaleState(val);
          try {
            localStorage.setItem(STORAGE_KEY, val);
          } catch {
            // ignore
          }
        }
      });

      const onChromeChanged = (
        changes: Record<string, chrome.storage.StorageChange>,
        areaName: string
      ) => {
        if (areaName === "local" && changes[STORAGE_KEY]) {
          const next = changes[STORAGE_KEY].newValue;
          if (next === "en" || next === "id") {
            setLocaleState(next);
          }
        }
      };

      chrome.storage.onChanged.addListener(onChromeChanged);
      const onLocalEvent = () => setLocaleState(getInitialLocale());
      window.addEventListener("securedocs-locale-change", onLocalEvent);
      return () => {
        chrome.storage.onChanged.removeListener(onChromeChanged);
        window.removeEventListener("securedocs-locale-change", onLocalEvent);
      };
    }

    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY && (e.newValue === "en" || e.newValue === "id")) {
        setLocaleState(e.newValue);
      }
    };
    const onLocalEvent = () => setLocaleState(getInitialLocale());
    window.addEventListener("storage", onStorage);
    window.addEventListener("securedocs-locale-change", onLocalEvent);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("securedocs-locale-change", onLocalEvent);
    };
  }, []);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore
    }
    window.dispatchEvent(new Event("securedocs-locale-change"));
    if (typeof chrome !== "undefined" && chrome.storage?.local) {
      chrome.storage.local.set({ [STORAGE_KEY]: next });
    }
  }, []);

  const t = useCallback(
    (key: TranslationKey, params?: Record<string, string | number>): string => {
      let text: string = translations[locale][key] ?? translations.en[key] ?? key;
      if (params) {
        for (const [k, v] of Object.entries(params)) {
          text = text.replace(new RegExp(`\\{${k}\\}`, "g"), String(v));
        }
      }
      return text;
    },
    [locale]
  );

  return { locale, setLocale, t };
}

export const LanguageToggle: React.FC<{
  locale: Locale;
  setLocale: (locale: Locale) => void;
}> = ({ locale, setLocale }) => {
  return (
    <div
      className="segmented-control"
      role="group"
      aria-label="Language switcher"
      style={{ padding: 2 }}
    >
      <button
        type="button"
        className={`segmented-item ${locale === "en" ? "active" : ""}`}
        style={{ padding: "3px 8px", fontSize: "0.6875rem" }}
        onClick={() => setLocale("en")}
      >
        EN
      </button>
      <button
        type="button"
        className={`segmented-item ${locale === "id" ? "active" : ""}`}
        style={{ padding: "3px 8px", fontSize: "0.6875rem" }}
        onClick={() => setLocale("id")}
      >
        ID
      </button>
    </div>
  );
};
