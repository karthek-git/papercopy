import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { resolveLanguage, setLanguage, t } from '@shared/i18n.js';

const STORAGE_KEY = 'paper-to-pc.language';
const I18nContext = createContext({ pref: 'system', setPref: () => {} });

function readPref() {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    return value === 'en' || value === 'de' ? value : 'system';
  } catch {
    return 'system';
  }
}

/**
 * Language = the stored choice, or the system language when the choice is "System default".
 * Only this one setting is stored on the device (no patient data).
 */
export function I18nProvider({ children }) {
  const [pref, setPrefState] = useState(readPref);
  const lang = resolveLanguage(pref, window.navigator.languages ?? [window.navigator.language]);
  setLanguage(lang); // synchronously, so every t() call below this render uses the right language

  useEffect(() => { document.documentElement.lang = lang; }, [lang]);

  const setPref = useCallback((next) => {
    const value = next === 'en' || next === 'de' ? next : 'system';
    try {
      if (value === 'system') window.localStorage.removeItem(STORAGE_KEY);
      else window.localStorage.setItem(STORAGE_KEY, value);
    } catch {
      // Storage may be blocked (private mode): the choice then only lasts until the page is closed.
    }
    setPrefState(value);
  }, []);

  const value = useMemo(() => ({ pref, setPref, lang }), [pref, setPref, lang]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export const useI18n = () => useContext(I18nContext);

/** A small "EN | DE" text switch for the top app bar. Highlights the language in use (also when it came from the system). */
export function LanguageSelect() {
  const { lang, setPref } = useI18n();
  return (
    <div className="lang-switch" role="group" aria-label={t('app.language')}>
      {[['en', 'EN'], ['de', 'DE']].map(([code, label], index) => (
        <span key={code} className="lang-switch__item">
          {index > 0 && <span className="lang-switch__sep" aria-hidden="true">|</span>}
          <button type="button" lang={code} aria-pressed={lang === code} onClick={() => setPref(code)}>{label}</button>
        </span>
      ))}
    </div>
  );
}
