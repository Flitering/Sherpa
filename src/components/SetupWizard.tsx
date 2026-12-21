import { LanguagePicker } from "./LanguagePicker";
import { ui } from "../lib/i18n";
import { useState } from "react";
import type { GameMode } from "../types";
import type { AppState } from "../lib/store";
import { newPlayer, removePlayer } from "../lib/store";
import DeletePlayer from "./DeletePlayer";
import type { NavLink } from "./NavigatorTab";
import type { LogState } from "../lib/gamelogs";
import { fsSupported } from "../lib/navigator";
import { desktop, type HotkeyId } from "../lib/desktop";
import { useHotkeys } from "./DesktopPanels";
import TermsModal from "./TermsModal";

interface Props {
    state: AppState;
    setState: (fn: (s: AppState) => AppState) => void;
    shots: NavLink;
    logs: NavLink;
    connect: (which: "shots" | "logs") => void;
    log?: LogState;
    lastShot?: string;
    onSyncHistory: () => void;
    historyProgress?: string;
    syncNote?: string;
    screenshotKey: string;
    overlayOpen: boolean;
    onClose: () => void;
}

const steps = () => ["Начало", "Группа", "Скриншоты", "Логи игры", desktop ? "Виджет поверх игры" : "Окно поверх игры", "Готово"];

const copy = (t: string) => navigator.clipboard?.writeText(t).catch(() => {});

/** Мастер первой настройки: что подключить, зачем и как проверить. */
export default function SetupWizard(p: Props) {
    const [step, setStep] = useState(0);
    const [terms, setTerms] = useState(false);
    const [notif, setNotif] = useState(typeof Notification !== "undefined" ? Notification.permission : "denied");
    const hotkeys = useHotkeys();
    const hk = (id: HotkeyId) => hotkeys.find((h) => h.id === id)?.accelerator || ui("выкл.");
    const supported = !!desktop || fsSupported();
    const me = p.state.players.find((x) => x.id === p.state.activePlayer) ?? p.state.players[0];

    const STEPS = steps().map(label => ui(label));
    const next = () => setStep((s) => Math.min(STEPS.length - 1, s + 1));
    const prev = () => setStep((s) => Math.max(0, s - 1));

    return (
        <div className="modal-back">
            <div className="modal wizard">
                <div className="wiz-head">
                    <b>{ui("Первая настройка")}</b>
                    <div className="wiz-steps">
                        {STEPS.map((t, i) => (
                            <button key={t} className={"wiz-dot" + (i === step ? " on" : i < step ? " done" : "")} onClick={() => setStep(i)} title={t}>
                                {i < step ? "✓" : i + 1}
                            </button>
                        ))}
                    </div>
                    <button className="link" onClick={p.onClose}>
                        {ui("закрыть")}
                    </button>
                </div>

                <div className="wiz-body">
                    <LanguagePicker />
                    <h2>{STEPS[step]}</h2>

                    {step === 0 && (
                        <>
                            <p>{ui("Sherpa ведёт тебя по квестам: делит цели на рейды, строит путь по улицам и через двери, а в рейде показывает стрелку к следующей цели.")}</p>
                            <p>{ui("Настройка займёт пару минут. Каждый шаг можно пропустить и вернуться позже — кнопка «⚙ Настройка» вверху.")}</p>
                            <div className="wiz-note">
                                <b>{ui("Безопасно для аккаунта.")}</b> {ui("Приложение не читает память игры, не встраивается в неё и не нажимает клавиши. Оно только читает файлы, которые игра сама пишет на диск: скриншоты и логи.")}
                            </div>
                            <p className="hint">
                                {ui("Sherpa — неофициальный бесплатный проект, не связанный с Battlestate Games. Продолжая, ты принимаешь")}{" "}
                                <button className="link" onClick={() => setTerms(true)}>
                                    {ui("условия использования")}
                                </button>
                                .
                            </p>
                            {terms && <TermsModal onClose={() => setTerms(false)} />}
                            {!supported && <div className="wiz-warn">{ui("Этот браузер не умеет следить за папками. Установи приложение Sherpa для Windows — в нём навигатор работает в любом случае.")}</div>}
                        </>
                    )}

                    {step === 1 && (
                        <>
                            <p>{ui("Кто идёт в рейд? Отметь себя — к этому игроку будут применяться логи и скриншоты с этого компьютера.")}</p>
                            {p.state.players.map((pl, i) => (
                                <div className="player" key={pl.id}>
                                    <label className="me">
                                        <input type="radio" name="wiz-me" checked={p.state.activePlayer === pl.id} onChange={() => p.setState((s) => ({ ...s, activePlayer: pl.id }))} />
                                        {ui("это я")}
                                    </label>
                                    <span style={{ color: pl.color, fontWeight: 800 }}>{i + 1}</span>
                                    <input
                                        className="pname"
                                        value={pl.name}
                                        onChange={(e) => p.setState((s) => ({ ...s, players: s.players.map((x) => (x.id === pl.id ? { ...x, name: e.target.value } : x)) }))}
                                    />
                                    <label>
                                        {ui("ур.")}
                                        <input
                                            type="number"
                                            min={1}
                                            max={79}
                                            value={pl.level}
                                            onChange={(e) =>
                                                p.setState((s) => ({ ...s, players: s.players.map((x) => (x.id === pl.id ? { ...x, level: Number(e.target.value) || 1 } : x)) }))
                                            }
                                        />
                                    </label>
                                    {p.state.players.length > 1 && <DeletePlayer name={pl.name} onDelete={() => p.setState((s) => removePlayer(s, pl.id))} />}
                                </div>
                            ))}
                            <div className="row">
                                <button onClick={() => p.setState((s) => ({ ...s, players: [...s.players, newPlayer(ui`Игрок ${s.players.length + 1}`, s.players.length)] }))}>{ui("+ Игрок")}</button>
                            </div>
                            <p>{ui("Режим игры:")}</p>
                            <div className="seg">
                                {(["regular", "pve"] as GameMode[]).map((m) => (
                                    <button key={m} className={p.state.mode === m ? "on" : ""} onClick={() => p.setState((s) => ({ ...s, mode: m }))}>
                                        {m === "regular" ? "PvP" : "PvE"}
                                    </button>
                                ))}
                            </div>
                        </>
                    )}

                    {step === 2 && (
                        <>
                            <p>
                                <b>{ui("Как приложение узнаёт, где ты.")}</b> {ui("Само оно экран не снимает. Когда ты в рейде нажимаешь клавишу скриншота, игра сохраняет картинку и записывает в имя файла твои координаты и направление взгляда. Sherpa читает только имя нового файла.")}
                            </p>
                            <ol className="wiz-list">
                                <li>
                                    {ui("В игре проверь клавишу:")} <i>{ui("Настройки → Управление → «Скриншот»")}</i>{ui(". Подойдёт любая — Sherpa следит за новыми файлами, а не за клавиатурой.")}
                                    <label className="field">
                                        {ui("Твоя клавиша (для подсказок)")}
                                        <input value={p.state.screenshotKey ?? ""} placeholder="Print Screen" onChange={(e) => p.setState((s) => ({ ...s, screenshotKey: e.target.value }))} />
                                    </label>
                                </li>
                                {desktop ? (
                                    <li>{ui("Папка скриншотов находится сама. Если ниже «не найдено» — сделай один скриншот в игре или выбери папку вручную.")}</li>
                                ) : (
                                <>
                                <li>
                                    {ui("Нажми кнопку ниже и выбери папку")}
                                    <code className="copy" onClick={() => copy("%USERPROFILE%\\Documents\\Escape from Tarkov\\Screenshots")} title={ui("Скопировать")}>
                                        {ui("Документы\\Escape from Tarkov\\Screenshots")}
                                    </code>
                                    {ui("— путь можно вставить в адресную строку окна выбора. Если папки нет — сделай один скриншот в игре, она появится.")}
                                </li>
                                <li>{ui("Браузер спросит разрешение на просмотр файлов — разреши. Доступ только на чтение и только к этой папке.")}</li>
                                </>
                                )}
                            </ol>
                            <LinkRow label={ui("Папка скриншотов")} link={p.shots} onConnect={() => p.connect("shots")} />
                            {p.shots.status === "on" && (
                                <div className="wiz-note">
                                    {ui("Проверка: зайди в игру и нажми")} {p.screenshotKey}. {p.lastShot ? <b>{ui("Получено:")} {p.lastShot}</b> : ui("Пока новых скриншотов нет.")}
                                </div>
                            )}
                        </>
                    )}

                    {step === 3 && (
                        <>
                            <p>
                                <b>{ui("Логи игры")}</b> {ui("нужны, чтобы Sherpa сама: узнавала карту и начало рейда (и предлагала открыть навигатор), отмечала взятые и сданные квесты, понимала PvP или PvE.")}
                            </p>
                            {desktop ? (
                                <p className="hint">{ui("Папка логов находится сама по месту установки игры (лаунчер BSG или Steam). Если не нашлась — выбери папку Logs вручную.")}</p>
                            ) : (
                            <ol className="wiz-list">
                                <li>
                                    {ui("Выбери папку")} <b>Logs</b> {ui("в папке установки игры. Обычно:")}
                                    <code className="copy" onClick={() => copy("C:\\Battlestate Games\\Escape from Tarkov\\Logs")} title={ui("Скопировать")}>
                                        C:\Battlestate Games\Escape from Tarkov\Logs
                                    </code>
                                    {ui("(если игра стоит на другом диске — путь тот же, только буква диска другая).")}
                                </li>
                                <li>{ui("Разреши браузеру просмотр этой папки.")}</li>
                            </ol>
                            )}
                            <LinkRow label={ui("Папка логов")} link={p.logs} onConnect={() => p.connect("logs")} />
                            {p.logs.status === "on" && (
                                <>
                                    <div className="wiz-note">
                                        {p.log?.logFile ? (
                                            <>
                                                {ui("Найдена сессия игры")} <b>{p.log.logFile}</b>
                                                {p.log.sessionMode && <> {ui("· режим")} {p.log.sessionMode === "pve" ? "PvE" : "PvP"}</>}
                                                {p.log.mapNameId && <> {ui("· последняя карта")} {p.log.mapNameId}</>}
                                            </>
                                        ) : (
                                            ui("Сессий игры пока не найдено — запусти игру, логи появятся.")
                                        )}
                                    </div>
                                    <button className="primary" onClick={p.onSyncHistory} disabled={!!p.historyProgress}>
                                        {p.historyProgress ?? ui`⟳ Загрузить прогресс квестов из всех логов (игрок «${me.name}»)`}
                                    </button>
                                    <div className="hint">{ui("Игра хранит логи только последних сессий: квесты, взятые раньше, по логам не найти — распознай список заданий со скриншота на вкладке «Квесты».")}</div>
                                    {p.syncNote && <div className="sync-note">{p.syncNote}</div>}
                                </>
                            )}
                        </>
                    )}

                    {step === 4 && desktop && (
                        <>
                            <p>{ui("В рейде навигатор с миникартой показывается в прозрачном виджете поверх игры. Двигай его за верхнюю полосу, размер меняй за края.")}</p>
                            <ol className="wiz-list">
                                <li>
                                    {ui("В игре включи")} <i>{ui("Настройки → Графика → Режим экрана: «Оконный без рамки»")}</i>{ui(". В полноэкранном режиме окна поверх игры не видны.")}
                                </li>
                                <li>{ui("Когда начнётся рейд, виджет откроется сам и предложит маршрут — выбери рейд прямо в нём.")}</li>
                                <li>
                                    {ui("Горячие клавиши:")} <kbd>{hk("overlay")}</kbd> {ui("показать/скрыть,")} <kbd>{hk("clickThrough")}</kbd> {ui("пропускать клики в игру,")} <kbd>{hk("done")}</kbd> {ui("цель выполнена,")} <kbd>{hk("skip")}</kbd> {ui("пропустить. Переназначить — на вкладке «Навигатор».")}
                                </li>
                            </ol>
                            <label className="check">
                                <input type="checkbox" checked={p.state.autoOverlay !== false} onChange={(e) => p.setState((s) => ({ ...s, autoOverlay: e.target.checked }))} /> {ui("Открывать виджет при начале рейда")}
                            </label>
                            <div className="row">
                                <button onClick={() => (p.overlayOpen ? desktop!.overlay.close() : desktop!.overlay.open())}>{p.overlayOpen ? ui("Скрыть виджет") : ui("Показать виджет")}</button>
                            </div>
                        </>
                    )}

                    {step === 4 && !desktop && (
                        <>
                            <p>{ui("В рейде навигатор показывается в маленьком окне поверх всех окон — его можно двигать и менять размер.")}</p>
                            <ol className="wiz-list">
                                <li>
                                    {ui("В игре включи")} <i>{ui("Настройки → Графика → Режим экрана: «Оконный без рамки»")}</i>{ui(". В полноэкранном режиме окна поверх игры не видны (можно вынести окно на второй монитор).")}
                                </li>
                                <li>
                                    {ui("Разреши уведомления — Sherpa позовёт, когда начнётся рейд, даже если браузер свёрнут.")}
                                    <div className="row">
                                        <button
                                            className={notif === "granted" ? "" : "primary"}
                                            disabled={notif === "granted" || typeof Notification === "undefined"}
                                            onClick={async () => setNotif(await Notification.requestPermission())}
                                        >
                                            {notif === "granted" ? ui("✓ Уведомления разрешены") : ui("Разрешить уведомления")}
                                        </button>
                                    </div>
                                </li>
                                <li>
                                    {ui("Когда начнётся рейд, появится предложение «Открыть навигатор» — одно нажатие откроет окно. Начать вручную можно на вкладке «Рейды» → «В рейд».")}
                                </li>
                            </ol>
                        </>
                    )}

                    {step === 5 && (
                        <>
                            <ul className="wiz-check">
                                <li className={p.state.players.length ? "ok" : ""}>{ui("Группа:")} {p.state.players.map((x) => x.name).join(", ")}</li>
                                <li className={p.shots.status === "on" ? "ok" : ""}>{ui("Скриншоты:")} {p.shots.status === "on" ? ui("подключены") : ui("не подключены — не будет позиции на карте")}</li>
                                <li className={p.logs.status === "on" ? "ok" : ""}>{ui("Логи:")} {p.logs.status === "on" ? ui("подключены") : ui("не подключены — карту и квесты придётся отмечать вручную")}</li>
                                {desktop ? (
                                    <li className={p.state.autoOverlay !== false ? "ok" : ""}>{ui("Виджет:")} {p.state.autoOverlay !== false ? ui("откроется сам при начале рейда") : ui`открывается вручную (${hk("overlay")})`}</li>
                                ) : (
                                    <li className={notif === "granted" ? "ok" : ""}>{ui("Уведомления:")} {notif === "granted" ? ui("разрешены") : ui("выключены")}</li>
                                )}
                            </ul>
                            <p>{ui("Дальше: вкладка «Квесты» — отметь взятые квесты (или распознай их со скриншота списка заданий), затем «Рейды».")}</p>
                        </>
                    )}
                </div>

                <div className="wiz-foot">
                    <button onClick={prev} disabled={step === 0}>
                        {ui("← Назад")}
                    </button>
                    {step < STEPS.length - 1 ? (
                        <button className="primary" onClick={next}>
                            {step === 0 ? ui("Начать") : ui("Дальше →")}
                        </button>
                    ) : (
                        <button className="primary" onClick={p.onClose}>
                            {ui("Готово")}
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
}

function LinkRow({ label, link, onConnect }: { label: string; link: NavLink; onConnect: () => void }) {
    return (
        <div className={"link-row " + link.status}>
            <span className="led" />
            <div className="link-info">
                <b>{label}</b>: {link.status === "on" ? ui`подключена (${link.name})` : link.status === "need-permission" ? ui("нужно разрешение") : link.status === "error" ? ui("ошибка") : ui("не подключена")}
                {link.error && <div className="warn">{link.error}</div>}
            </div>
            {desktop ? (
                <button className={link.status === "on" ? "" : "primary"} onClick={onConnect}>
                    {link.status === "on" ? ui("Изменить…") : ui("Выбрать папку")}
                </button>
            ) : (
                link.status !== "on" && (
                    <button className="primary" onClick={onConnect}>
                        {link.status === "need-permission" ? ui("Разрешить") : ui("Выбрать папку")}
                    </button>
                )
            )}
        </div>
    );
}
