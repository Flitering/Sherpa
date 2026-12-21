import { ui } from "./i18n.ts";
// Локальное хранение прогресса в браузере (localStorage), импорт и экспорт в файл.

import { useEffect, useRef, useState } from "react";
import { desktop } from "./desktop";
import type { GameMode, Player } from "../types";
import type { RaidSettings } from "./raids";
import type { QuestPick } from "./quests";

export interface AppState {
    version: 1;
    mode: GameMode;
    mapKey: string;
    activePlayer: string;
    players: Player[];
    raidSettings?: RaidSettings;
    /** Время последнего применённого события лога по режимам (regular/pve). */
    logSync?: Record<string, number>;
    /** Автоматически отмечать квесты по логам игры. */
    autoSync?: boolean;
    /** Разведцентр 3 уровня: комиссия барахолки −30%. */
    intelCenter?: boolean;
    /** Мастер первой настройки пройден или закрыт. */
    setupDone?: boolean;
    /** Клавиша скриншота в игре (для подсказок; приложение ловит сами файлы, клавиша любая). */
    screenshotKey?: string;
    /** Десктоп: открывать виджет автоматически, когда начинается рейд. */
    autoOverlay?: boolean;
    /** Квесты, которые игрок собирается выполнять. Нет записи — все. */
    questPick?: QuestPick;
}

const KEY = "sherpa:v1";

/** Цвет игрока — только #rrggbb: он подставляется в разметку меток на карте. */
export const safeColor = (c: unknown) => (typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c) ? c : "#9a9a9a");
export const PLAYER_COLORS = ["#4ccdea", "#f5af5a", "#aadd89", "#cba8ff", "#ff8a8a"];

export const newPlayer = (name: string, index: number): Player => ({
    id: Math.random().toString(36).slice(2, 10),
    name,
    color: PLAYER_COLORS[index % PLAYER_COLORS.length],
    level: 15,
    tasks: {},
    objectivesDone: {},
});

function initial(): AppState {
    const me = newPlayer("Игрок 1", 0);
    return { version: 1, mode: "regular", mapKey: "streets-of-tarkov", activePlayer: me.id, players: [me, newPlayer("Игрок 2", 1)] };
}

function parse(raw: string | null): AppState | null {
    if (!raw) return null;
    try {
        const s = JSON.parse(raw) as AppState;
        if (s.version !== 1 || !Array.isArray(s.players) || !s.players.length) return null;
        sanitizePlayers(s);
        // старые имена по умолчанию → «Игрок N»
        s.players = s.players.map((p, i) => (p.name === "Я" || p.name === "Друг" ? { ...p, name: ui`Игрок ${i + 1}` } : p));
        return s;
    } catch {
        return null; // повреждённые данные
    }
}

let fromStorage = false;
function load(): AppState {
    let raw: string | null = null;
    try {
        raw = localStorage.getItem(KEY);
    } catch {
        /* хранилище недоступно */
    }
    const s = parse(raw);
    fromStorage = !!s;
    return s ?? initial();
}

export function usePersistentState() {
    const [state, setState] = useState<AppState>(load);
    // приложение: если внутреннее хранилище пустое (сбой, перенос), прогресс восстанавливается из файла
    const restored = useRef(!desktop || fromStorage);
    useEffect(() => {
        if (restored.current) return;
        desktop!.store.load().then((raw) => {
            const s = parse(raw);
            restored.current = true;
            if (s) setState(s);
        });
    }, []);
    useEffect(() => {
        const json = JSON.stringify(state);
        try {
            localStorage.setItem(KEY, json);
        } catch {
            /* приватный режим браузера — прогресс просто не сохранится */
        }
        if (!desktop || !restored.current) return; // не затираем файл, пока не прочитали его
        const t = setTimeout(() => desktop!.store.save(json).catch(() => {}), 800);
        return () => clearTimeout(t);
    }, [state]);
    return [state, setState] as const;
}

export function exportState(state: AppState) {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `sherpa-progress-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
}

export async function importState(file: File): Promise<AppState> {
    if (file.size > 20_000_000) throw new Error(ui("Слишком большой файл"));
    const s = JSON.parse(await file.text()) as AppState;
    if (s.version !== 1 || !Array.isArray(s.players) || !s.players.length) throw new Error(ui("Это не файл прогресса Sherpa"));
    // файл мог прийти от другого человека — приводим к ожидаемому виду
    sanitizePlayers(s);
    return s;
}

function sanitizePlayers(s: AppState) {
    s.players = s.players
        .filter((p) => p && typeof p === "object" && typeof p.id === "string")
        .map((p, i) => ({
            id: p.id.slice(0, 40),
            sharedAt: typeof p.sharedAt === "number" ? p.sharedAt : undefined,
            name: String(p.name ?? ui`Игрок ${i + 1}`).slice(0, 40),
            color: safeColor(p.color),
            level: Math.min(79, Math.max(1, Number(p.level) || 1)),
            tasks: p.tasks && typeof p.tasks === "object" ? p.tasks : {},
            storyFocus: p.storyFocus && typeof p.storyFocus === "object" ? p.storyFocus : {},
            objectivesDone: p.objectivesDone && typeof p.objectivesDone === "object" ? p.objectivesDone : {},
        }));
    if (!s.players.some((p) => p.id === s.activePlayer)) s.activePlayer = s.players[0]?.id;
    const pick = s.questPick;
    const ids = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 5000) : []);
    s.questPick = pick && typeof pick === "object" && ["all", "story", "none"].includes(pick.base) ? { base: pick.base, on: ids(pick.on), off: ids(pick.off) } : undefined;
}

/** Удалить игрока; если это был «я» — «я» становится первый из оставшихся. */
export function removePlayer(s: AppState, id: string): AppState {
    const players = s.players.filter((p) => p.id !== id);
    if (!players.length) return s;
    return { ...s, players, activePlayer: s.activePlayer === id ? players[0].id : s.activePlayer };
}
