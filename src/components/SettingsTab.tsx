import { LanguagePicker } from "./LanguagePicker";
import { ui } from "../lib/i18n";
import { useEffect, useState } from "react";
import type { PlayerFix } from "../lib/navigator";
import type { LogState } from "../lib/gamelogs";
import { fsSupported } from "../lib/navigator";
import { desktop } from "../lib/desktop";
import type { Player } from "../types";
import type { SimCfg, SimMode } from "../lib/sim";
import { SIM_MODES } from "../lib/sim";
import { AppPanel, PricePanel } from "./DesktopPanels";
import type { NavLink } from "./NavigatorTab";

interface Props {
    shots: NavLink;
    logs: NavLink;
    connectShots: () => void;
    connectLogs: () => void;
    disconnect: (which: "shots" | "logs") => void;
    fix?: PlayerFix;
    log?: LogState;
    meName: string;
    autoSync: boolean;
    setAutoSync: (b: boolean) => void;
    onSyncHistory: () => void;
    syncNote?: string;
    historyProgress?: string;
    screenshotKey: string;
    setScreenshotKey: (k: string) => void;
    onDataUpdated: () => void;
    players: Player[];
    activePlayer: string;
    /** Сбросить статусы квестов и отметки целей игрока (или всех — null). */
    onResetProgress: (playerId: string | null) => void;
    /** Симулятор движения (отладка): прогон игрока, чтобы смотреть перестроение маршрута. */
    sim: {
        cfg: SimCfg;
        setCfg: (c: SimCfg) => void;
        /** прогон идёт прямо сейчас */
        on: boolean;
        /** есть незавершённый прогон (его можно продолжить шагами) */
        has: boolean;
        text?: string;
        onStart: () => void;
        onPause: () => void;
        onResume: () => void;
        onStep: () => void;
        onStop: () => void;
    };
}

/** «log_2026.10.22_22-32-15_…» → «22.10.2026 22:32». */
function sessionDate(folder: string) {
    const m = /log_(\d{4})\.(\d{2})\.(\d{2})_(\d{2})-(\d{2})/.exec(folder);
    return m ? `${m[3]}.${m[2]}.${m[1]} ${m[4]}:${m[5]}` : folder;
}

const STATUS = { off: "не найдено", "need-permission": "нужно разрешение", on: "подключено", error: "ошибка" };

export default function SettingsTab(p: Props) {
    const filesOk = !!desktop || fsSupported();
    return (
        <div className="tab">
            <LanguagePicker />
            {filesOk ? (
                <>
                    <div className="panel-title">
                        <span>{ui("Позиция по скриншотам")}</span>
                    </div>
                    <p className="hint">
                        {desktop ? ui("Папка скриншотов игры находится автоматически. ") : ui("Выбери папку Документы\\Escape From Tarkov\\Screenshots. ")}
                        {ui("Нажимай в рейде клавишу скриншота — игра запишет координаты и направление взгляда в имя файла, навигатор покажет тебя на карте. Подходит")}{" "}
                        <b>{ui("любая")}</b> {ui("клавиша: приложение следит за новыми файлами, а не за клавиатурой.")}
                    </p>
                    <Link desktopMode={!!desktop} label={ui("Скриншоты")} link={p.shots} onConnect={p.connectShots} onOff={() => p.disconnect("shots")} />
                    <label className="field">
                        {ui("Клавиша скриншота в игре (для подсказок)")}
                        <input value={p.screenshotKey} onChange={(e) => p.setScreenshotKey(e.target.value)} placeholder="Print Screen" />
                    </label>
                    {p.fix && (
                        <div className="fix">
                            x {p.fix.position.x.toFixed(1)} · y {p.fix.position.y.toFixed(1)} · z {p.fix.position.z.toFixed(1)}
                            {p.fix.heading !== undefined && ui` · взгляд ${Math.round(p.fix.heading)}°`}
                        </div>
                    )}

                    <div className="panel-title">
                        <span>{ui("Симулятор движения (отладка)")}</span>
                    </div>
                    <p className="hint">
                        {ui("Позиция рисуется сама и подаётся в то же состояние, что и разбор имён файлов скриншотов: наглядно видно, как маршрут перестраивается под перемещение игрока. Во время прогона настоящие скриншоты игнорируются. Если рейда нет в логах игры, начало рейда и точка старта подставляются, чтобы режим «от твоей позиции» заработал. В любом режиме прогона позицию можно поставить и вручную — кликом по свободному месту карты или перетаскиванием маркера игрока.")}
                    </p>
                    <div className="row">
                        <label className="field">
                            {ui("Как идём")}
                            <select value={p.sim.cfg.mode} onChange={(e) => p.sim.setCfg({ ...p.sim.cfg, mode: e.target.value as SimMode })}>
                                {SIM_MODES.map((m) => (
                                    <option key={m.id} value={m.id}>
                                        {ui(m.name)}
                                    </option>
                                ))}
                            </select>
                        </label>
                        <label className="field">
                            {ui("Скорость, м/с")}
                            <input type="number" min={0.5} max={30} step={0.5} value={p.sim.cfg.speed} onChange={(e) => p.sim.setCfg({ ...p.sim.cfg, speed: Math.max(0.5, Number(e.target.value) || 0.5) })} />
                        </label>
                        <label className="field">
                            {ui("Шаг каждый, с")}
                            <input type="number" min={0.2} max={10} step={0.2} value={p.sim.cfg.every} onChange={(e) => p.sim.setCfg({ ...p.sim.cfg, every: Math.max(0.2, Number(e.target.value) || 0.2) })} />
                        </label>
                        <label className="field">
                            {ui("Радиус кругов и блуждания, м (с нового прогона)")}
                            <input type="number" min={10} max={600} step={10} value={p.sim.cfg.radius} onChange={(e) => p.sim.setCfg({ ...p.sim.cfg, radius: Math.max(10, Number(e.target.value) || 10) })} />
                        </label>
                    </div>
                    <label className="check">
                        <input type="checkbox" checked={p.sim.cfg.autoStart} onChange={(e) => p.sim.setCfg({ ...p.sim.cfg, autoStart: e.target.checked })} /> {ui("автостарт: после «Пуск» игрок сразу идёт; без галочки прогон сразу встаёт на паузу")}
                    </label>
                    <label className="check">
                        <input type="checkbox" checked={p.sim.cfg.loop} onChange={(e) => p.sim.setCfg({ ...p.sim.cfg, loop: e.target.checked })} /> {ui("повторять маршрут по кругу")}
                    </label>
                    <label className="check">
                        <input type="checkbox" checked={p.sim.cfg.eat} onChange={(e) => p.sim.setCfg({ ...p.sim.cfg, eat: e.target.checked })} /> {ui("отмечать цели взятыми при подходе (только в сессии, прогресс не сохраняется)")}
                    </label>
                    <label className="check">
                        <input type="checkbox" checked={p.sim.cfg.inRaid} onChange={(e) => p.sim.setCfg({ ...p.sim.cfg, inRaid: e.target.checked })} /> {ui("считать, что мы в рейде (стрелка HUD и перестроение остатка маршрута)")}
                    </label>
                    <div className="row">
                        {p.sim.cfg.mode === "manual" ? (
                            <button onClick={p.sim.onStart}>{p.sim.has ? ui("Вернуть в начало") : ui("Пуск")}</button>
                        ) : p.sim.on ? (
                            <button onClick={p.sim.onPause}>{ui("Пауза")}</button>
                        ) : p.sim.has ? (
                            <button onClick={p.sim.onResume}>{ui("Продолжить")}</button>
                        ) : (
                            <button onClick={p.sim.onStart}>{ui("Пуск")}</button>
                        )}
                        {p.sim.cfg.mode !== "manual" && !p.sim.on && p.sim.has && (
                            <button onClick={p.sim.onStart}>{ui("Заново")}</button>
                        )}
                        {p.sim.cfg.mode !== "manual" && (
                            <button onClick={p.sim.onStep} disabled={!p.sim.has || p.sim.on}>
                                {ui("▸ Шаг")}
                            </button>
                        )}
                        <button onClick={p.sim.onStop} disabled={!p.sim.has}>
                            {ui("Стоп")}
                        </button>
                    </div>
                    {p.sim.cfg.mode === "manual" && (
                        <p className="hint">
                            {ui("В ручном режиме игрок ходит только от вас: клик по свободному месту карты или перетаскивание синего маркера игрока. Перестроение маршрута при этом работает по обычным правилам — свои пороги «ушёл далеко» и пауза между перестроениями.")}
                        </p>
                    )}
                    {p.sim.text && <div className="fix">{p.sim.text}</div>}

                    <div className="panel-title">
                        <span>{ui("Логи игры")}</span>
                    </div>
                    <p className="hint">{ui("Из логов — карта, начало и конец рейда, режим PvP/PvE и взятые/сданные квесты.")}</p>
                    <Link desktopMode={!!desktop} label={ui("Логи")} link={p.logs} onConnect={p.connectLogs} onOff={() => p.disconnect("logs")} />
                    {p.logs.status === "on" && (
                        <div className="fix">
                            {p.log?.logFile ? (
                                <>
                                    {ui("Сессия игры:")} <b>{sessionDate(p.log.logFile)}</b>
                                    {p.log.mapNameId ? (
                                        <>
                                            {" "}
                                            {ui("· последний рейд:")} <b>{p.log.mapNameId}</b>
                                            {p.log.raidStart && ` · ${p.log.raidConfirmed === false ? ui("поиск матча") : ui("начало")} ${new Date(p.log.raidStart).toLocaleTimeString(document.documentElement.lang)}`}
                                        </>
                                    ) : (
                                        ui(" · рейдов в ней пока нет")
                                    )}
                                </>
                            ) : (
                                ui("В папке нет сессий игры — проверь, что выбрана папка Logs той игры, в которую играешь (в версии 1.0 это …\\build\\Logs).")
                            )}
                        </div>
                    )}
                    {p.logs.status === "on" && (
                        <>
                            <label className="check">
                                <input type="checkbox" checked={p.autoSync} onChange={(e) => p.setAutoSync(e.target.checked)} /> {ui("Отмечать квесты по логам (игрок «")}{p.meName}»)
                            </label>
                            <button onClick={p.onSyncHistory} disabled={!!p.historyProgress}>
                                {p.historyProgress ?? ui("⟳ Загрузить прогресс из всех логов игры")}
                            </button>
                            <div className="hint">{ui("Игра хранит логи только последних сессий: квесты, взятые раньше, по логам не найти — распознай список заданий со скриншота на вкладке «Квесты».")}</div>
                        </>
                    )}
                    {p.syncNote && <div className="sync-note">{p.syncNote}</div>}
                </>
            ) : (
                <p className="hint">{ui("Папки игры (скриншоты и логи) в этом браузере недоступны. Установи приложение Sherpa для Windows — в нём всё работает без настроек браузера.")}</p>
            )}

            <ResetPanel players={p.players} activePlayer={p.activePlayer} onReset={p.onResetProgress} />

            {desktop && <PricePanel />}

            {desktop && <DataPanel onUpdated={p.onDataUpdated} />}

            {desktop && <AppPanel />}
        </div>
    );
}

/** Сброс статусов квестов — чтобы заново загрузить их из логов или распознать со скриншота. */
function ResetPanel({ players, activePlayer, onReset }: { players: Player[]; activePlayer: string; onReset: (id: string | null) => void }) {
    const [who, setWho] = useState<string>(activePlayer);
    const [note, setNote] = useState<string>();
    const target = who === "all" ? null : players.find((x) => x.id === who) ?? null;
    const count = (target ? [target] : players).reduce((n, x) => n + Object.keys(x.tasks).length, 0);
    return (
        <>
            <div className="panel-title">
                <span>{ui("Прогресс квестов")}</span>
            </div>
            <p className="hint">
                {ui("Сброс снимает у игрока все отметки «активен» и «выполнен» и галочки целей. После него прогресс можно собрать заново: «Загрузить прогресс из всех логов игры» выше и «Распознать задания со скриншота» на вкладке «Квесты».")}
            </p>
            <div className="row">
                <select value={who} onChange={(e) => setWho(e.target.value)}>
                    {players.map((x) => (
                        <option key={x.id} value={x.id}>
                            {x.name}
                        </option>
                    ))}
                    {players.length > 1 && <option value="all">{ui("все игроки")}</option>}
                </select>
                <button
                    className="danger"
                    disabled={!count}
                    onClick={() => {
                        const name = target ? ui`игрока «${target.name}»` : ui("всех игроков");
                        if (!window.confirm(ui`Сбросить статусы квестов ${name}? Отметок: ${count}. Отменить сброс нельзя.`)) return;
                        onReset(target ? target.id : null);
                        setNote(ui`Сброшено отметок: ${count}.`);
                    }}
                >
                    {ui("Сбросить статусы квестов")}
                </button>
            </div>
            {note && <div className="sync-note">{note}</div>}
        </>
    );
}

/** Обновление цен tarkov.dev прямо из приложения. */
function DataPanel({ onUpdated }: { onUpdated: () => void }) {
    const [info, setInfo] = useState<{ lastSync: number | null; hasUserData: boolean }>();
    const [busy, setBusy] = useState(false);
    const [log, setLog] = useState<string[]>([]);
    useEffect(() => {
        desktop!.data.info().then(setInfo);
        return desktop!.data.onProgress((m) => setLog((l) => [...l.slice(-6), m]));
    }, []);
    return (
        <>
            <div className="panel-title">
                <span>{ui("Цены tarkov.dev")}</span>
                <small>{info?.lastSync ? ui`обновлено ${new Date(info.lastSync).toLocaleString(document.documentElement.lang)}` : ui("нет обновлений")}</small>
            </div>
            <p className="hint">{ui("Карты и квесты входят в сборку Sherpa.")}</p>
            <button
                disabled={busy}
                onClick={async () => {
                    setBusy(true);
                    setLog([]);
                    try {
                        await desktop!.data.sync();
                        setInfo(await desktop!.data.info());
                        onUpdated();
                    } catch (e) {
                        setLog((l) => [...l, ui("Ошибка: ") + (e as Error).message]);
                    } finally {
                        setBusy(false);
                    }
                }}
            >
                {busy ? ui("⏳ Обновляю…") : ui("⟳ Обновить цены")}
            </button>
            {log.length > 0 && <pre className="raw">{log.join("\n")}</pre>}
        </>
    );
}

function Link({ label, link, onConnect, onOff, desktopMode }: { label: string; link: NavLink; onConnect: () => void; onOff: () => void; desktopMode: boolean }) {
    return (
        <div className={"link-row " + link.status}>
            <span className="led" />
            <div className="link-info">
                <b>{label}</b>: {ui(STATUS[link.status])}
                {link.name && <div className="muted path">{link.name}</div>}
                {link.error && <div className="warn">{link.error}</div>}
            </div>
            {desktopMode ? (
                <div className="row">
                    <button onClick={onConnect}>{ui("Выбрать…")}</button>
                    {link.status === "on" && (
                        <button onClick={onOff} title={ui("Снова искать автоматически")}>
                            {ui("Авто")}
                        </button>
                    )}
                </div>
            ) : link.status === "on" ? (
                <button onClick={onOff}>{ui("Отключить")}</button>
            ) : (
                <button className="primary" onClick={onConnect}>
                    {link.status === "need-permission" ? ui("Разрешить") : ui("Выбрать папку")}
                </button>
            )}
        </div>
    );
}
