import { useSyncExternalStore } from "react";
import { currentLanguage, setLanguage, subscribeLanguage, ui } from "../lib/i18n";
import { desktop } from "../lib/desktop";

export function LanguagePicker() {
    const language = useSyncExternalStore(subscribeLanguage, currentLanguage);
    return (
        <label className="language-picker">
            {ui("Язык интерфейса")}
            <select value={language} onChange={event => {
                const next = event.target.value === "en" ? "en" : "ru";
                setLanguage(next);
                void desktop?.app.setPrefs({ language: next });
            }}>
                <option value="ru" lang="ru">Русский</option>
                <option value="en" lang="en">English</option>
            </select>
        </label>
    );
}
