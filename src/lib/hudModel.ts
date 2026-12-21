import { ui, pointName } from "./i18n.ts";
// Модель навигатора: всё, что показывает HUD, в виде простых данных.
// Её считает главное окно и отправляет в окно-виджет поверх игры (там только отрисовка).

import type { GameMap, MapDisplay, MapPoint, Vec3 } from "../types";
import type { RaidStep } from "./raids";
import { relativeBearing, type PlayerFix } from "./navigator";
import { OBJECTIVE_LABEL } from "./quests";
import { layerRu, type DetailRoute } from "./navdetail";
import { fmtMin, type Raid } from "./raids";
import type { Section } from "./passages";

export interface Guide {
    points: [number, number][];
    length: number;
    detail?: DetailRoute;
    sections?: Section[];
    blocked?: boolean;
    pending?: boolean;
}

const LOOKAHEAD_M = 20;
const FLOOR_M = 3.2;

/** В тесных коридорах смотрим ближе, чтобы не пропустить поворот. */
function lookahead(points: [number, number][], left: number): { x: number; z: number } {
    for (let i = 1; i < points.length; i++) {
        const [x0, z0] = points[i - 1];
        const [x1, z1] = points[i];
        const d = Math.hypot(x1 - x0, z1 - z0);
        if (d >= left) return { x: x0 + ((x1 - x0) * left) / d, z: z0 + ((z1 - z0) * left) / d };
        left -= d;
    }
    const [x, z] = points[points.length - 1];
    return { x, z };
}

/** Вектор (dx, dz) в игре → экранное направление «как на карте». */
export function mapScreenVec(display: MapDisplay, dx: number, dz: number): [number, number] {
    const a = (display.coordinateRotation * Math.PI) / 180;
    const lng = dx * Math.cos(a) - dz * Math.sin(a);
    const lat = dx * Math.sin(a) + dz * Math.cos(a);
    return [lng, -lat];
}

export interface HudPoint {
    x: number;
    y: number;
    z: number;
    label: string;
    target?: boolean;
    /** Другое возможное место той же цели (маршрут ведёт к ближайшему). */
    alt?: boolean;
}

export interface HudModel {
    raid: { name: string; color: string };
    map: { key: string; name: string; display: MapDisplay };
    /** Отсчёт таймера рейда (мс) и длительность рейда (с). */
    timerStart: number;
    raidSec: number;
    stepText: string;
    behindMin: number;
    goalName: string;
    objType?: string;
    objText?: string;
    players: { name: string; color: string }[];
    hasTarget: boolean;
    /** У цели несколько мест: можно отметить «здесь нет». left — сколько мест осталось, empty — сколько уже пустых. */
    spots?: { left: number; empty: number };
    fix?: { x: number; y: number; z: number; heading?: number; time: number };
    distance?: number;
    arrowDeg?: number;
    turnText: string;
    floorText: string;
    nextAction: string;
    pathMin?: number;
    arrived: boolean;
    guide?: [number, number][];
    /** Короткое сообщение о перестроении маршрута — видно в виджете, пока не исчезнет. */
    note?: string;
    points: HudPoint[];
    extract?: { x: number; y: number; z: number; name: string };
    screenshotKey: string;
    /** Позицию рисует симулятор движения (отладка) — в виджете это надо видеть. */
    sim?: boolean;
}

export interface HudInput {
    map: GameMap;
    raid: Raid;
    timerStart: number;
    fix?: PlayerFix;
    target?: RaidStep;
    remaining: RaidStep[];
    extract?: MapPoint;
    guide?: Guide;
    screenshotKey: string;
    now: number;
    /** Позицию рисует симулятор движения (отладка). */
    sim?: boolean;
    /** Короткое сообщение о перестроении маршрута (игрок в игре, а перестроение меняет цель). */
    note?: string;
    /** Места, отмеченные «здесь нет» в этом рейде: id точки маршрута → число. */
    emptied?: Record<string, number>;
}

export function guidance(map: GameMap, fix?: PlayerFix, goal?: Vec3, guide?: Guide) {
    if (guide?.blocked) return {
        distance: undefined, arrowDeg: undefined, arrived: false, floorText: "",
        turnText: guide.pending ? ui("Расчёт пути…") : ui("Нет пути"), nextAction: guide.pending ? "" : ui("Проверь этаж и проходы"),
    };
    const first = guide?.sections?.[0];
    let distance: number | undefined;
    let arrowDeg: number | undefined;
    let turnText = "";
    let floorText = "";
    if (fix && goal) {
        const turn = guide?.points[1];
        const aim = turn && (first || guide.detail)
            ? { x: turn[0], z: turn[1], y: fix.position.y }
            : turn ? { ...lookahead(guide.points, LOOKAHEAD_M), y: goal.y } : goal;
        distance = guide ? guide.length : Math.hypot(goal.x - fix.position.x, goal.z - fix.position.z);
        const rel = relativeBearing(fix, aim);
        if (rel !== undefined) {
            arrowDeg = rel;
            const a = Math.abs(Math.round(rel));
            turnText = a < 15 ? ui("прямо") : a > 160 ? ui("развернись") : `${rel > 0 ? ui("направо") : ui("налево")} ${a}°`;
        } else {
            const [sx, sy] = mapScreenVec(map.display, aim.x - fix.position.x, aim.z - fix.position.z);
            arrowDeg = (Math.atan2(sx, -sy) * 180) / Math.PI;
            turnText = ui("по карте");
        }
        const dy = goal.y - fix.position.y;
        if (first) {
            floorText = first.stair ?? "";
            if (first.points.length < 2 || (first.stair && first.length < 1)) {
                arrowDeg = undefined;
                turnText = first.stair ? ui(first.transition ?? "Лестница").toLowerCase() : "";
            }
        } else if (Math.abs(dy) > FLOOR_M * 0.8) {
            const floors = Math.max(1, Math.round(Math.abs(dy) / FLOOR_M));
            floorText = ui`${dy > 0 ? ui("▲ выше") : ui("▼ ниже")} на ${floors} эт.`;
        }
    }

    // ближайшее действие по пути: вход, лестница
    let nextAction = first?.stair && first.length >= 1 ? ui`${ui(first.transition ?? "Лестница")} через ${Math.round(first.length)} м` : "";
    if (first?.door !== undefined) {
        nextAction = first.door < 1.5 ? ui("Пройди через дверь") : ui`Дверь через ${Math.round(first.door)} м`;
    }
    if (guide?.detail) {
        if (guide.points.length < 2) {
            arrowDeg = undefined;
            turnText = "";
        }
        const pts = guide.points;
        const cum = [0];
        for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
        const ev = guide.detail.events[0];
        if (ev) {
            let bi = 0;
            let bd = Infinity;
            pts.forEach(([px, pz], i) => {
                const dd = Math.hypot(px - ev.x, pz - ev.z);
                if (dd < bd) {
                    bd = dd;
                    bi = i;
                }
            });
            const d = Math.max(0, Math.round(cum[bi]));
            const what = ev.kind === "door-in" ? ui("вход в здание") : ev.kind === "door-out" ? ui("выход на улицу") : `${ev.kind === "up" ? ui("▲ наверх") : ui("▼ вниз")}: ${layerRu(ev.toLayerName ?? "")}`;
            nextAction = d < 3 ? what : ui`${what} · через ${d} м`;
        }
    }

    const remaining = guide ? guide.length : fix && goal ? Math.hypot(goal.x - fix.position.x, goal.z - fix.position.z) : undefined;
    const arrived = remaining !== undefined && remaining < (first || guide?.detail ? 2 : 7) && first?.door === undefined && !floorText && !guide?.detail?.events.length;
    return { distance, arrowDeg, turnText, floorText, nextAction, arrived };
}

export function computeHud(inp: HudInput): HudModel {
    const { map, raid, fix, target, extract, guide } = inp;
    const goal: Vec3 | undefined = target?.point ?? extract?.position;
    const goalName = target ? target.stop.task.name : extract ? ui`Выход: ${pointName(extract)}` : ui("Проверьте выходы во вкладке «Рейды»");

    const directions = guidance(map, fix, goal, guide);
    const elapsed = (inp.now - inp.timerStart) / 1000;
    const idx = target ? raid.steps.indexOf(target) : -1;
    return {
        raid: { name: ui(raid.name), color: raid.color },
        map: { key: map.key, name: map.name, display: map.display },
        timerStart: inp.timerStart,
        raidSec: (map.raidDuration ?? 40) * 60,
        stepText: target ? ui`Точка ${raid.index + 1}.${idx + 1} · ${idx + 1} из ${raid.steps.length}` : ui("Финиш — к выходу"),
        behindMin: target && elapsed - target.eta > 60 ? Math.round((elapsed - target.eta) / 60) : 0,
        goalName,
        objType: target ? ui(OBJECTIVE_LABEL[target.stop.objective.type] ?? "") : undefined,
        objText: target?.stop.objective.text,
        players: target ? target.stop.players.map((p) => ({ name: p.name, color: p.color })) : [],
        hasTarget: !!target,
        spots:
            target && (target.stop.points.length > 1 || inp.emptied?.[target.stop.id])
                ? { left: target.stop.points.length, empty: inp.emptied?.[target.stop.id] ?? 0 }
                : undefined,
        fix: fix ? { ...fix.position, heading: fix.heading, time: fix.time } : undefined,
        ...directions,
        pathMin: guide && !guide.blocked ? Math.max(1, Math.round((guide.length * 1.1) / 2.2 / 60)) : undefined,
        guide: guide?.points,
        note: inp.note,
        points: inp.remaining.flatMap((s) => {
            const label = `${raid.index + 1}.${raid.steps.indexOf(s) + 1}`;
            const alts = s.stop.points.filter((p) => p.position !== s.point).map((p) => ({ ...p.position, label, alt: true }));
            return [...alts, { ...s.point, label, target: s === target }];
        }),
        extract: extract ? { ...extract.position, name: extract.name } : undefined,
        screenshotKey: inp.screenshotKey,
        sim: inp.sim,
    };
}

/** Предложение «Рейд начался» для виджета. */
export interface RaidOffer {
    mapName: string;
    startedAt: number;
    defaultRaid: number;
    raids: { index: number; name: string; steps: number; time: string; best: boolean; color: string }[];
    /** Подсказка: от чего построен маршрут и какие выходы учтены. */
    note?: string;
}

export function raidOffer(mapName: string, startedAt: number, raids: Raid[], defaultRaid: number, note?: string): RaidOffer {
    return {
        mapName,
        startedAt,
        defaultRaid,
        note,
        raids: raids.map((r) => ({ index: r.index, name: r.name, steps: r.steps.length, time: fmtMin(r.totalSec), best: !!r.best, color: r.color })),
    };
}

/** Что отправляется в окно-виджет. */
export type OverlayModel = { kind: "idle" } | { kind: "offer"; offer: RaidOffer } | { kind: "hud"; hud: HudModel };

export const fmtClock = (sec: number) => {
    const s = Math.max(0, Math.floor(sec));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
