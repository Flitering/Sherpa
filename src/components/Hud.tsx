import { ui, pointName } from "../lib/i18n";
import { exitFrame, exitGlyph, exitInk, exitBackground } from "../lib/exitIcon";
import { useEffect, useState } from "react";
import type { GameMap, MapPoint, Vec3 } from "../types";
import type { Raid, RaidStep } from "../lib/raids";
import type { PlayerFix } from "../lib/navigator";
import { OBJECTIVE_LABEL } from "../lib/quests";
import { guidance, type Guide } from "../lib/hudModel";

export interface Session {
    raid: Raid;
    startedAt: number;
    skipped: string[];
    /** Сколько мест цели отмечено «здесь нет» в этом рейде (id точки маршрута → число). */
    emptied?: Record<string, number>;
}

/** У цели несколько мест появления предмета — можно отметить «здесь нет» и идти к следующему. */
export const canMarkEmpty = (session: Session, s: RaidStep) => s.stop.points.length > 1 || !!session.emptied?.[s.stop.id];

/** «место 2 из 5 · пустых 1» — для цели с несколькими местами. */
export function spotsText(session: Session, s: RaidStep): string {
    const empty = session.emptied?.[s.stop.id] ?? 0;
    const left = s.stop.points.length;
    if (left < 2 && !empty) return "";
    return ui`мест осталось: ${left}${empty ? ui` · пустых: ${empty}` : ""}`;
}

interface Props {
    map: GameMap;
    session: Session;
    fix?: PlayerFix;
    target?: RaidStep;
    remaining: RaidStep[];
    extract?: MapPoint;
    onDone: () => void;
    onSkip: () => void;
    /** Предмета на этом месте нет — убрать место и перестроить маршрут. */
    onEmpty: () => void;
    onStop?: () => void;
    raidStartFromLog?: number;
    /** Путь от игрока до цели по сетке проходимости. */
    guide?: Guide;
    /** Компактный вид: стрелка, дистанция, цель и таймер — для окна поверх игры. */
    compact?: boolean;
    onToggleCompact?: () => void;
    /** Верхняя полоса — ручка для перетаскивания плавающего виджета. */
    onDragStart?: (e: React.PointerEvent) => void;
    /** Клавиша скриншота, которую игрок назначил в игре. */
    screenshotKey?: string;
    /** Позицию рисует симулятор (отладка) — предупреждаем, чтобы не путать с игрой. */
    sim?: boolean;
}

/** Текущее время раз в секунду — только для HUD, не для всего приложения. */
function useNow() {
    const [now, setNow] = useState(Date.now());
    useEffect(() => {
        const t = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(t);
    }, []);
    return now;
}

const fmt = (sec: number) => {
    const s = Math.max(0, Math.floor(sec));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** Вектор (dx, dz) в игре → экранное направление: при известном взгляде — «вперёд вверх», иначе как на карте. */
function screenVec(map: GameMap, fix: PlayerFix | undefined, dx: number, dz: number): [number, number] {
    if (fix?.heading !== undefined) {
        const rel = Math.atan2(dx, dz) - (fix.heading * Math.PI) / 180;
        const r = Math.hypot(dx, dz);
        return [r * Math.sin(rel), -r * Math.cos(rel)];
    }
    const a = (map.display.coordinateRotation * Math.PI) / 180;
    const lng = dx * Math.cos(a) - dz * Math.sin(a);
    const lat = dx * Math.sin(a) + dz * Math.cos(a);
    return [lng, -lat];
}

export default function Hud({ map, session, fix, target, remaining, extract, onDone, onSkip, onEmpty, onStop, raidStartFromLog, guide, compact, onToggleCompact, onDragStart, sim, screenshotKey = "Print Screen" }: Props) {
    const now = useNow();
    const start = raidStartFromLog && raidStartFromLog > session.startedAt - 10 * 60_000 ? raidStartFromLog : session.startedAt;
    const elapsed = (now - start) / 1000;
    const raidSec = (map.raidDuration ?? 40) * 60;
    const goal: Vec3 | undefined = target?.point ?? extract?.position;
    const goalName = target ? target.stop.task.name : extract ? ui`Выход: ${pointName(extract)}` : ui("Проверьте выходы во вкладке «Рейды»");

    const { distance, arrowDeg, turnText, floorText, nextAction, arrived } = guidance(map, fix, goal, guide);
    const age = fix ? Math.round((now - fix.time) / 1000) : undefined;
    const behind = target ? elapsed - target.eta : 0;

    return (
        <div className={"hud" + (compact ? " compact" : "")}>
            <div className={"hud-top" + (onDragStart ? " draggable" : "")} style={{ borderColor: session.raid.color }} onPointerDown={onDragStart} title={onDragStart ? ui("Перетащи, чтобы передвинуть") : undefined}>
                <span className="hud-raid" style={{ color: session.raid.color }}>
                    {onDragStart && <span className="grip">⠿ </span>}
                    {ui(session.raid.name)}
                </span>
                <span className={"hud-timer" + (elapsed > raidSec * 0.85 ? " late" : "")}>
                    {fmt(elapsed)} <small>/ {fmt(raidSec)}</small>
                </span>
                {onToggleCompact && (
                    <button className="hud-mini" onPointerDown={(e) => e.stopPropagation()} onClick={onToggleCompact} title={compact ? ui("Развернуть") : ui("Свернуть в компактный вид")}>
                        {compact ? "▣" : "▭"}
                    </button>
                )}
            </div>

            <div className="hud-main">
                <div className={"hud-arrow" + (arrived ? " arrived" : "")}>
                    {arrived ? (
                        <span className="hud-here">{ui("НА МЕСТЕ")}</span>
                    ) : arrowDeg !== undefined ? (
                        <svg viewBox="-50 -50 100 100" style={{ transform: `rotate(${arrowDeg}deg)` }}>
                            <path d="M0 -42 L26 18 L0 6 L-26 18 Z" />
                        </svg>
                    ) : (
                        <span className="hud-noscr">
                            {ui("нажми")}
                            <br />
                            <b>{screenshotKey}</b>
                        </span>
                    )}
                </div>
                <div className="hud-dist">
                    {distance !== undefined ? (
                        <>
                            <b>{Math.round(distance)}</b> {ui("м")}
                        </>
                    ) : (
                        "—"
                    )}
                    <div className="hud-turn">{turnText}</div>
                    {guide && !guide.blocked && <div className="hud-path">{ui("по пути · ~")}{Math.max(1, Math.round((guide.length * 1.1) / 2.2 / 60))} {ui("мин")}</div>}
                    {floorText && <div className="hud-floor">{floorText}</div>}
                    {nextAction && <div className="hud-next">{nextAction}</div>}
                </div>
            </div>

            {compact ? (
                <div className="hud-target">
                    <div className="hud-name">{goalName}</div>
                    {target && (
                        <div className="hud-obj">
                            <b>{ui(OBJECTIVE_LABEL[target.stop.objective.type] ?? "")}</b> {target.stop.objective.text}
                        </div>
                    )}
                    {target && (
                        <button className="primary wide" onClick={onDone}>
                            {ui("✓ Выполнено")}
                        </button>
                    )}
                    {target && canMarkEmpty(session, target) && (
                        <button className="wide" onClick={onEmpty} title={ui("Предмета здесь нет — к следующему возможному месту")}>
                            {ui("✗ Здесь нет ·")} {target.stop.points.length > 1 ? ui`ещё ${target.stop.points.length - 1}` : ui("мест не осталось")}
                        </button>
                    )}
                </div>
            ) : (
                <>
            <div className="hud-target">
                <div className="hud-step">
                    {target ? ui`Точка ${session.raid.steps.indexOf(target) + 1} из ${session.raid.steps.length}` : ui("Финиш")}
                    {target && behind > 60 && <span className="late"> {ui("· отстаём на")} {Math.round(behind / 60)} {ui("мин")}</span>}
                </div>
                <div className="hud-name">{goalName}</div>
                {target && (
                    <div className="hud-obj">
                        <b>{ui(OBJECTIVE_LABEL[target.stop.objective.type] ?? "")}</b> {target.stop.objective.text}
                    </div>
                )}
                {target && spotsText(session, target) && <div className="hud-spots">{spotsText(session, target)}</div>}
                {target && (
                    <div className="hud-who">
                        {target.stop.players.map((p) => (
                            <span key={p.id} style={{ color: p.color }}>
                                ● {p.name}{" "}
                            </span>
                        ))}
                    </div>
                )}
            </div>

            <Radar map={map} fix={fix} steps={remaining} target={target} extract={extract} color={session.raid.color} />

            <div className="hud-actions">
                {target && (
                    <button className="primary" onClick={onDone}>
                        {ui("✓ Выполнено")}
                    </button>
                )}
                {target && canMarkEmpty(session, target) && (
                    <button onClick={onEmpty} title={ui("Предмета здесь нет — убрать место и перестроить маршрут")}>
                        {ui("✗ Здесь нет")}
                    </button>
                )}
                {target && <button onClick={onSkip}>{ui("Пропустить")}</button>}
                {onStop && <button onClick={onStop}>{ui("Закончить")}</button>}
            </div>
                </>
            )}
            <div className="hud-foot">
                {age === undefined ? ui`Позиции ещё нет: нажми ${screenshotKey} в игре` : ui`позиция ${age} с назад${sim ? ui(" · симулятор") : ""}`}
            </div>
        </div>
    );
}

const RADAR_RANGE = 150; // м до края

function Radar({ map, fix, steps, target, extract, color }: { map: GameMap; fix?: PlayerFix; steps: RaidStep[]; target?: RaidStep; extract?: MapPoint; color: string }) {
    if (!fix) return null;
    const R = 70;
    const k = R / RADAR_RANGE;
    const place = (p: Vec3) => {
        let [x, y] = screenVec(map, fix, p.x - fix.position.x, p.z - fix.position.z);
        x *= k;
        y *= k;
        const r = Math.hypot(x, y);
        const clamped = r > R - 4;
        if (clamped) {
            x *= (R - 4) / r;
            y *= (R - 4) / r;
        }
        return { x, y, clamped };
    };
    return (
        <svg className="radar" viewBox={`${-R - 2} ${-R - 2} ${2 * R + 4} ${2 * R + 4}`}>
            <circle r={R} className="radar-bg" />
            <circle r={R / 2} className="radar-ring" />
            <line x1={-R} x2={R} className="radar-ring" />
            <line y1={-R} y2={R} className="radar-ring" />
            {extract && (() => {
                const p = place(extract.position);
                return <g transform={`translate(${p.x * .96} ${p.y * .96}) scale(.72)`} stroke={exitInk}>
                    <title>{ui("Выход")}</title>
                    <path d={exitFrame} fill={exitBackground} strokeWidth={1.3} />
                    <path d={exitGlyph} fill="none" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
                </g>;
            })()}
            {steps.map((s) => {
                const p = place(s.point);
                const isT = s === target;
                return <circle key={s.stop.id} cx={p.x} cy={p.y} r={isT ? 5 : 3} fill={isT ? color : "none"} stroke={color} strokeWidth={1.5} opacity={p.clamped && !isT ? 0.5 : 1} />;
            })}
            <path d="M0 -7 L5 5 L0 2 L-5 5 Z" className="radar-me" />
            <text y={R - 6} className="radar-scale">{RADAR_RANGE} {ui("м")}</text>
        </svg>
    );
}
