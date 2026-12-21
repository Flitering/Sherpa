import english from "./en.json" with { type: "json" };

export type Language = "ru" | "en";
const key = "sherpa:ui:language";
const listeners = new Set<() => void>();
const messages: Record<string, string> = english;
let language: Language = "ru";

export const currentLanguage = () => language;
export const isEnglish = () => language === "en";
export function subscribeLanguage(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}

function apply(next: Language) {
    if (typeof document !== "undefined") document.documentElement.lang = next;
    if (next === language) return;
    language = next;
    listeners.forEach(listener => listener());
}

export function setLanguage(next: Language) {
    try { localStorage.setItem(key, next); } catch { /* session only */ }
    apply(next);
}

if (typeof window !== "undefined") {
    try { apply(localStorage.getItem(key) === "en" ? "en" : "ru"); } catch { apply("ru"); }
    window.addEventListener("storage", event => {
        if (event.key === key) apply(event.newValue === "en" ? "en" : "ru");
    });
}

// Only translate developer-authored copy. Interpolated player names and OCR results are opaque.
export function ui(source: string | TemplateStringsArray, ...values: unknown[]): string {
    const raw = typeof source === "string" ? source : source.join("{}");
    if (!isEnglish() && typeof source === "string") return source;
    const id = raw.trim().replace(/\s+/g, " ");
    const translated = isEnglish() && Object.hasOwn(messages, id)
        ? raw.slice(0, raw.indexOf(raw.trim())) + messages[id] + raw.slice(raw.trimEnd().length)
        : raw;
    let index = 0;
    return values.length ? translated.replace(/\{\}/g, () => String(values[index++])) : translated;
}

export function pointName(point: {name: string; nameEn?: string}) {
    return isEnglish() && point.nameEn ? point.nameEn : ui(point.name);
}
