import { useSyncExternalStore } from "react";
import { ui, currentLanguage, subscribeLanguage, pointName } from "./lib/i18n";
import { automatic, exitNote, ordinary } from "./lib/exits";
import { onLevel } from "./lib/crs";
import { calibrateDecks } from "./lib/passages";
import { indoor } from "./lib/indoor";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Bundle, GameMode, Player, Task, TaskStatus, Vec3 } from "./types";
import { loadBundle } from "./lib/bundle";
import { usePersistentState } from "./lib/store";
import { activeStops, isPicked, loadout, objectivePoints, taskOnMap, togglePick, type QuestPick } from "./lib/quests";
import { readExtractsFromShot } from "./lib/extractOcr";
import { DEFAULT_RAID_SETTINGS, approachJump, dropSpot, planRaids, planWithSpawn, rerouteFrom, type Raid, type RaidPlan, type RaidSettings, type RaidStep } from "./lib/raids";
import { COOLDOWN_MS, MOVE_M, movedFrom, worthReordering } from "./lib/replan";
import { DEFAULT_SIM, simFix, simPlace, simStart, simStep, simText, type SimCfg, type SimState } from "./lib/sim";
import { refineRaids } from "./lib/realRoutes";
import { loadSvgText, useNavGrid } from "./lib/useNavGrid";
import { correctedTasks, storyOwner, type Corrections } from "./lib/campaign";
import { useSticky } from "./lib/sticky";
import { desktop, desktopDir, type OverlayAction, type OverlayState } from "./lib/desktop";
import { computeHud, raidOffer, type Guide, type OverlayModel } from "./lib/hudModel";
import WindowControls from "./components/TitleBar";
import { UpdateBadge } from "./components/DesktopPanels";
import { detailRoute, type DetailRoute } from "./lib/navdetail";
import { dist as straightDist } from "./lib/route";
import {
    ensurePermission,
    loadHandle,
    pickDirectory,
    saveHandle,
    watchScreenshots,
    type PlayerFix,
} from "./lib/navigator";
import MapView, { type MapFocus } from "./components/MapView";
import QuestsTab, { type StopLabel } from "./components/QuestsTab";
import RaidsTab from "./components/RaidsTab";
import LoadoutTab from "./components/LoadoutTab";
import PlayersTab from "./components/PlayersTab";
import NavigatorTab, { type NavLink } from "./components/NavigatorTab";
import SettingsTab from "./components/SettingsTab";
import SetupWizard from "./components/SetupWizard";
import RaidPrompt from "./components/RaidPrompt";
import Hud, { type Session } from "./components/Hud";
import InRaidTab from "./components/InRaidTab";
import { patchPlayers, useRaidHistory, type RaidPatch, type RaidSnap } from "./lib/raidHistory";
import QuestScan from "./components/QuestScan";
import MarketTab from "./components/MarketTab";
import PriceTip from "./components/PriceTip";
import { hideTip, loadMarket, MarketContext, refreshMarket, showTip, type Market } from "./lib/market";
import { scanTaskHistory, watchLogs, type LogState } from "./lib/gamelogs";
import { applyActiveList, applyTaskEvents, type SyncSummary } from "./lib/progressSync";

type Tab = "quests" | "story" | "raids" | "loadout" | "market" | "nav" | "inraid" | "players" | "settings";
type Which = "shots" | "logs";

/** Короткий сигнал о начале рейда. */
function beep() {
    try {
        const ctx = new AudioContext();
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.frequency.value = 880;
        g.gain.setValueAtTime(0.08, ctx.currentTime);
        g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.35);
        o.connect(g).connect(ctx.destination);
        o.start();
        o.stop(ctx.currentTime + 0.35);
    } catch {
        /* звук недоступен — не страшно */
    }
}

export default function App() {
    const language = useSyncExternalStore(subscribeLanguage, currentLanguage);
    const [state, setState] = usePersistentState();
    const [original, setBundle] = useState<Bundle | null>(null);
    const [changes, setChanges] = useSticky<Corrections>("story.positions", {});
    const bundle = useMemo(() => original && ({ ...original, tasks: correctedTasks(original.tasks,changes) }), [original,changes]);
    const [error, setError] = useState<string | null>(null);
    const [tab, setTab] = useSticky<Tab>("tab", "quests");
    const [focus, setFocus] = useState<MapFocus>();

    // планирование
    const [selectedRaid, setSelectedRaid] = useSticky<Record<string, number | null>>("selectedRaid", {});
    const [overrides, setOverrides] = useState<Record<string, Record<number,string>>>({});
    const [includeShoot, setIncludeShoot] = useSticky("includeShoot", false);
    const [showOther, setShowOther] = useSticky("showOther", false);
    const [showExtracts, setShowExtracts] = useSticky("showExtracts", true);
    const [showLabels, setShowLabels] = useSticky("showLabels", true);
    const [showHazards, setShowHazards] = useSticky("showHazards", true);
    /** Пути: по сетке карты или прямыми линиями. */
    const [routeMode, setRouteMode] = useSticky<"real" | "straight">("routeMode", "real");
    /** Выходы, доступные в текущем рейде, по картам. Нет записи — доступны все. */
    const [manualExits, setManualExits] = useState<Record<string,string[]>>({});
    const raidSettings: RaidSettings = state.raidSettings ?? DEFAULT_RAID_SETTINGS;

    // навигатор
    const [session, setSession] = useState<Session>();
    const [fix, setFix] = useState<PlayerFix & { mapKey: string }>();
    const [logState, setLogState] = useState<LogState>();
    const [links, setLinks] = useState<Record<Which, NavLink>>({ shots: { status: "off" }, logs: { status: "off" } });
    const [handles, setHandles] = useState<Partial<Record<Which, FileSystemDirectoryHandle>>>({});
    const [follow, setFollow] = useSticky("follow", true);
    const [autoMap, setAutoMap] = useSticky("autoMap", true);
    const [pip, setPip] = useState<Window | null>(null);
    const [showSetup, setShowSetup] = useState(() => !state.setupDone);
    const [lastShot, setLastShot] = useState<string>();
    // ---------- симулятор движения (отладка) ----------
    /** Настройки симулятора помнятся: проще всего снова запустить тот же прогон. */
    const [simCfgSaved, setSimCfg] = useSticky<SimCfg>("sim.cfg", DEFAULT_SIM);
    /** В сохранённых настройках старых версий нет новых полей — добиваем их значениями по умолчанию. */
    const simCfg = useMemo(() => ({ ...DEFAULT_SIM, ...simCfgSaved }), [simCfgSaved]);
    /** Идёт ли прогон сейчас (пауза оставляет позицию — можно шагать вручную). */
    const [simOn, setSimOn] = useState(false);
    /** Начало рейда, подставленное симулятором: без логов игры план от спавна не включился бы. */
    const [simRaid, setSimRaid] = useSticky<number | null>("sim.raid", null);
    /** Что рисовать на карте и что показать в настройках: траектория и показания. */
    const [simView, setSimView] = useState<{ trail: Vec3[]; text: string }>();
    const simRef = useRef<SimState | null>(null);
    /** Время начала рейда (по логу), для которого уже показали предложение. */
    const [promptedRaid, setPromptedRaid] = useSticky<number>("raid.prompted", 0);
    const [raidNote, setRaidNote] = useState<string>();
    /** Короткое сообщение в виджете поверх игры (там нет кнопки его закрыть, поэтому гаснет само). */
    const [routeNote, setRouteNote] = useState<string>();
    /** Первая позиция в текущем рейде (по скриншоту) — от неё строится маршрут. */
    const [raidSpawn, setRaidSpawn] = useSticky<{ raid: number; mapKey: string; pos: Vec3; late: boolean } | null>("raid.spawn", null);
    /**
     * Точка, от которой план текущего рейда перестроен: позиция игрока, если он ушёл со спавна
     * и перестроение дало выигрыш. Пока её нет — план считается от спавна.
     */
    const [planAnchor, setPlanAnchor] = useSticky<{ raid: number; mapKey: string; pos: Vec3; at: number } | null>("plan.anchor", null);
    /** Выходы, прочитанные со скриншота в этом рейде. */
    const [exitsNote, setExitsNote] = useSticky<{ raid: number; mapKey: string; names: string[] } | null>("raid.exits", null);
    // плавающий виджет: позиция и компактный режим запоминаются
    const [hudPos, setHudPos] = useSticky<{ x: number; y: number } | null>("hud.pos", null);
    const [hudCompact, setHudCompact] = useSticky("hud.compact", false);
    /** Номер версии цен: растёт после обновления из tarkov.dev. */
    const [dataRev, setDataRev] = useState(0);
    /** Окно-виджет поверх игры (десктоп). */
    const [ovState, setOvState] = useState<OverlayState>({ opacity: 0.6, clickThrough: false, open: false });
    const screenshotKey = state.screenshotKey || "Print Screen";

    useEffect(() => {
        let current = true;
        setBundle(previous => previous?.mode === state.mode ? previous : null);
        setError(null);
        loadBundle(state.mode)
            .then((data) => {
                if (!current) return;
                for (const map of data.maps) calibrateDecks(map.display);
                setBundle(data);
            })
            .catch((e) => {
                if (current) setError(e.message);
            });
        return () => { current = false; };
    }, [state.mode, language]);

    const gameMap = bundle?.maps.find((m) => m.key === state.mapKey) ?? bundle?.maps[0];
    const mapKey = gameMap?.key ?? "";
    const mapKeyRef = useRef(mapKey);
    mapKeyRef.current = mapKey;

    // ---------- цены ----------
    const [market, setMarket] = useState<Market | null>(null);
    useEffect(() => {
        setMarket(null);
        loadMarket(state.mode).then(setMarket).catch((e) => console.warn(e));
    }, [state.mode, dataRev]);
    const marketCtx = useMemo(
        () => ({
            market,
            intel: !!state.intelCenter,
            traders: bundle?.traders ?? {},
            showTip,
            hideTip,
        }),
        [market, state.intelCenter, bundle],
    );

    // ---------- рейды ----------
    // карта, рейды, пути и снаряжение — только по квестам, которые игрок выбрал
    const planBundle = useMemo(() => (bundle ? { ...bundle, tasks: bundle.tasks.filter((t) => isPicked(t, state.questPick)) } : null), [bundle, state.questPick]);
    const stops = useMemo(() => (planBundle && gameMap ? activeStops(planBundle, state.players, mapKey, includeShoot) : []), [planBundle, gameMap, state.players, mapKey, includeShoot]);
    // рейд по логам (нужен уже здесь: план зависит от точки спавна текущего рейда)
    const realRaidStart = logState?.raidStart;
    // поиск матча без загрузки карты (его могли отменить) считается рейдом 6 минут, загруженный рейд — 75
    const realRaidActive =
        !!realRaidStart && (!logState?.raidEnd || logState.raidEnd < realRaidStart) && Date.now() - realRaidStart < (logState?.raidConfirmed === false ? 6 : 75) * 60_000;
    // симулятор: своего рейда в логах нет — начало подставляем сами, иначе план от точки спавна не проснётся.
    // живой прогон держим живым и «рейд»: пока не нажали «Стоп», план и остаток маршрута считаются от позиции симулятора
    const simRaidNow = !realRaidActive && simRaid && !!simRef.current ? simRaid : undefined;
    const raidStartLog = realRaidActive ? realRaidStart : simRaidNow ?? realRaidStart;
    const raidActive = realRaidActive || !!simRaidNow;
    const exitScope = [state.mode, mapKey, raidActive ? raidStartLog : session?.startedAt ?? "plan"].join("/");
    const manual = manualExits[exitScope];
    const exitsLive = raidActive && exitsNote?.raid === raidStartLog && exitsNote?.mapKey === mapKey ? exitsNote : null;
    const allowedExtracts = useMemo(() => manual ? new Set(manual) : gameMap
        ? automatic(gameMap, raidActive || !!session, exitsLive?.names) : new Set<string>(),
        [manual,gameMap,raidActive,!!session,exitsLive]);
    const extractOverride = useMemo(() => ({
        [mapKey]:Object.fromEntries(Object.entries(overrides[exitScope] ?? {}).filter(([,name]) =>
            allowedExtracts.has(name) || gameMap?.transits.some(t=>t.name===name))),
    }), [mapKey,overrides,exitScope,allowedExtracts,gameMap]);
    const spawnHere = raidActive && raidSpawn && raidSpawn.raid === raidStartLog && raidSpawn.mapKey === mapKey ? raidSpawn : null;
    /**
     * От какой точки планируем рейд: спавн, а как только игрок от него ушёл — его текущая позиция
     * (её подтверждает перестроение ниже, иначе маршрут скакал бы на каждом шуме координат).
     */
    const anchor = useMemo(() => {
        if (!spawnHere) return undefined;
        const moved = planAnchor && planAnchor.raid === raidStartLog && planAnchor.mapKey === mapKey ? planAnchor : null;
        return moved ? { pos: moved.pos, startHere: true } : { pos: spawnHere.pos, startHere: spawnHere.late };
    }, [spawnHere, planAnchor, raidStartLog, mapKey]);
    const rawPlan: RaidPlan = useMemo(
        () =>
            !gameMap
                ? { raids: [], budgetSec: 0, raidSec: 0 }
                : anchor
                  ? planWithSpawn(gameMap, stops, raidSettings, anchor.pos, extractOverride[mapKey], allowedExtracts, anchor.startHere)
                  : planRaids(gameMap, stops, raidSettings, extractOverride[mapKey], allowedExtracts),
        [gameMap, stops, raidSettings, extractOverride, mapKey, allowedExtracts, anchor],
    );

    // Реальные пути по сетке проходимости: считаются в фоне, до готовности — прямые линии.
    const { svc: gridSvc, status: navStatus } = useNavGrid(gameMap);
    // «По прямой» — сервис путей не используется вовсе
    const svc = routeMode === "real" ? gridSvc : null;
    const [refined, setRefined] = useState<{ from: RaidPlan; raids: Raid[] }>();
    useEffect(() => {
        if (!svc || !gameMap || !rawPlan.raids.length) return;
        let cancelled = false;
        refineRaids(svc, gameMap, rawPlan, raidSettings, extractOverride[mapKey], allowedExtracts)
            .then((raids) => !cancelled && setRefined({ from: rawPlan, raids }))
            .catch((e) => console.warn(ui("Не удалось уточнить пути:"), e));
        return () => {
            cancelled = true;
        };
    }, [svc, rawPlan, gameMap, raidSettings, extractOverride, mapKey, allowedExtracts]);
    const plan: RaidPlan = useMemo(() => {
        const p = svc && refined?.from === rawPlan ? { ...rawPlan, raids: refined.raids } : rawPlan;
        // в рейде с известным спавном рекомендуем рейд «от спавна»
        if (spawnHere) p.raids.forEach((r) => (r.best = r.index === 0));
        return p;
    }, [svc, refined, rawPlan, spawnHere]);
    const routesState =
        routeMode === "straight" ? "straight" : navStatus === "ready" ? (refined?.from === rawPlan || !rawPlan.raids.length ? "real" : "computing") : navStatus;
    const sel = selectedRaid[mapKey] ?? null;
    const setSel = (i: number | null) => setSelectedRaid((s) => ({ ...s, [mapKey]: i }));

    const sideTasks = useMemo(() => {
        if (!planBundle) return [];
        const out: { task: Task; text: string; players: Player[] }[] = [];
        for (const task of planBundle.tasks) {
            const owners = state.players.filter((p) => p.tasks[task.id] === "active");
            if (!owners.length) continue;
            for (const o of task.objectives) {
                if (!(o.maps.includes(mapKey) || (!task.chapter && task.map === mapKey && !o.maps.length))) continue;
                if (objectivePoints(o, mapKey).length && !(o.type === "shoot" && !includeShoot)) continue;
                if (["giveItem", "giveQuestItem", "taskStatus", "traderLevel", "traderStanding", "skill", "sellItem", "buildWeapon"].includes(o.type)) continue;
                const who = owners.filter((p) => !p.objectivesDone[o.id] && storyOwner(task,p,o));
                if (who.length) out.push({ task, text: o.text, players: who });
            }
        }
        return out;
    }, [planBundle, state.players, mapKey, includeShoot]);

    const otherTasks = useMemo(
        () => (planBundle && showOther ? planBundle.tasks.filter((t) => !t.chapter && taskOnMap(t, mapKey) && !state.players.some((p) => p.tasks[t.id])) : []),
        [planBundle, showOther, mapKey, state.players],
    );
    const gear = useMemo(() => (planBundle ? loadout(planBundle, state.players, mapKey) : null), [planBundle, state.players, mapKey]);

    // ---------- прогресс ----------
    const setTaskStatus = useCallback(
        (playerId: string, taskId: string, s: TaskStatus | undefined) =>
            setState((st) => ({
                ...st,
                players: st.players.map((p) => {
                    if (p.id !== playerId) return p;
                    const tasks = { ...p.tasks };
                    if (s) tasks[taskId] = s;
                    else delete tasks[taskId];
                    return { ...p, tasks };
                }),
            })),
        [setState],
    );
    const setObjective = useCallback(
        (playerIds: string[], objectiveId: string, done: boolean | "toggle") =>
            setState((st) => ({
                ...st,
                players: st.players.map((p) => {
                    if (!playerIds.includes(p.id)) return p;
                    const d = { ...p.objectivesDone };
                    const v = done === "toggle" ? !d[objectiveId] : done;
                    if (v) d[objectiveId] = true;
                    else delete d[objectiveId];
                    return { ...p, objectivesDone: d };
                }),
            })),
        [setState],
    );
    const setQuestPick = useCallback((questPick: QuestPick) => setState((st) => ({ ...st, questPick })), [setState]);
    const takeTask = useCallback(
        (taskId: string) => {
            const me = state.players.find((p) => p.id === state.activePlayer) ?? state.players[0];
            setTaskStatus(me.id, taskId, "active");
        },
        [state.players, state.activePlayer, setTaskStatus],
    );

    // ---------- сессия рейда ----------
    const isDone = useCallback(
        (s: RaidStep) =>
            s.stop.players.every((p) => {
                const live = state.players.find((x) => x.id === p.id);
                return !live || !!live.objectivesDone[s.stop.objective.id];
            }),
        [state.players],
    );
    const sessionOnMap = session && session.raid.steps[0] && plan ? session : undefined;
    const remaining = sessionOnMap ? sessionOnMap.raid.steps.filter((s) => !isDone(s) && !sessionOnMap.skipped.includes(s.stop.id)) : [];
    const target = remaining[0];
    const doneStops = useMemo(() => new Set((session?.raid.steps ?? plan.raids.flatMap((r) => r.steps)).filter(isDone).map((s) => s.stop.id)), [session, plan, isDone]);

    // ---------- история действий в рейде ----------
    // Отменяются только действия игрока над целями (выполнено / пропущено / «место пусто»). Снимок берём
    // по минимуму: маршрут, пропуски, пустые места и отметки целей у игроков. Возвращаем из снимка только
    // те отметки, которые поменяло само действие, — то, что успела поставить синхронизация логов или игрок
    // в «Группе», остаётся на месте. Перестроение маршрута под позицию и шаги симулятора историю не
    // открывают: для них отмены нет.
    const raidSnap = (): RaidSnap => ({ raid: session?.raid, skipped: session?.skipped ?? [], emptied: session?.emptied, players: state.players });
    const hist = useRaidHistory();
    useEffect(() => hist.commit(raidSnap()), [session, state.players]);
    /** Откатить или повторить шаг: маршрут и пропуски берём из шага, отметки возвращаем только те, что меняло действие. */
    const applyPatch = (ps: RaidPatch[]) => {
        for (const p of ps) {
            const s = p.session;
            if (s) setSession((cur) => (cur && s.raid ? { ...cur, raid: s.raid, skipped: s.skipped, emptied: s.emptied } : cur));
            if (p.objectives.length) setState((st) => ({ ...st, players: patchPlayers(st.players, p.objectives) }));
        }
    };
    const undoRaid = () => {
        const p = hist.undo();
        if (p) applyPatch([p]);
        return !!p;
    };
    const redoRaid = () => {
        const p = hist.redo();
        if (p) applyPatch([p]);
        return !!p;
    };
    /** Вернуть (или снова применить) запись журнала: вместе с ней откатываются те, что были после неё. */
    const revertRaid = (id: number, forward = false) => {
        const ps = hist.revert(id, forward);
        if (ps) applyPatch(ps);
        return !!ps;
    };

    /** Вкладке «В рейде»: снять или вернуть отметку подзадачи у всех её владельцев. */
    const markObjective = (task: Task, objectiveId: string, done: boolean, stopId?: string) => {
        // для цели из маршрута берём её участников (так же, как isDone), иначе — всех, кто взял квест
        const step = stopId ? session?.raid.steps.find((s) => s.stop.id === stopId) : undefined;
        const ids = (step ? step.stop.players : state.players.filter((p) => p.tasks[task.id] === "active")).map((p) => p.id);
        if (!ids.length) return;
        hist.open(`${done ? ui("цель выполнена") : ui("снята отметка")} · ${task.name}`, raidSnap());
        setObjective(ids, objectiveId, done);
    };
    const doneStop = (stopId: string) => {
        const step = session?.raid.steps.find((s) => s.stop.id === stopId);
        if (step) markObjective(step.stop.task, step.stop.objective.id, true, stopId);
    };
    /** Пропустить цель маршрута: пройти мимо, квест остаётся невзятым до следующего рейда. */
    const skipStop = (stopId: string) => {
        const step = session?.raid.steps.find((s) => s.stop.id === stopId);
        if (!step) return;
        hist.open(ui`цель пропущена · ${step.stop.task.name}`, raidSnap());
        setSession((s) => (s ? { ...s, skipped: [...s.skipped, stopId] } : s));
    };

    const startRaid = (i: number) => {
        const raid = plan.raids[i];
        if (!raid) return;
        setSession({ raid, startedAt: Date.now(), skipped: [] });
        setSel(i);
        hist.clear();
    };
    const stopRaid = () => {
        setSession(undefined);
        hist.clear();
        pip?.close();
    };
    const markDone = () => target && markObjective(target.stop.task, target.stop.objective.id, true, target.stop.id);
    const skip = () => target && skipStop(target.stop.id);
    /**
     * Предмета на месте нет: убрать это место и перестроить остаток маршрута от игрока.
     * Без аргументов — место текущей цели (кнопка в HUD); с аргументами — любое место на карте:
     * игрок мог свернуть с маршрута и проверить другое место по пути.
     */
    const markEmpty = (stopId?: string, point?: Vec3) => {
        const id = stopId ?? target?.stop.id;
        const spot = point ?? target?.point;
        if (!id || !spot || !session) return;
        const name = session.raid.steps.find((st) => st.stop.id === id)?.stop.task.name;
        hist.open(ui`место пусто${name ? ` · ${name}` : ""}`, raidSnap());
        const from = fix && fix.mapKey === mapKey ? fix.position : undefined;
        setSession((s) => {
            if (!s) return s;
            const pending = (st: RaidStep) => !isDone(st) && !s.skipped.includes(st.stop.id);
            const step = s.raid.steps.find((st) => st.stop.id === id);
            if (!step || !pending(step)) return s;
            const r = dropSpot(s.raid, id, spot, pending, raidSettings, from);
            return {
                ...s,
                raid: r.raid,
                // мест не осталось — цель в этом рейде не выполнить
                skipped: r.exhausted ? [...s.skipped, id] : s.skipped,
                emptied: { ...s.emptied, [id]: (s.emptied?.[id] ?? 0) + 1 },
            };
        });
    };

    // ---------- симулятор движения (отладка) ----------
    // Приложению про игрока нужна только позиция. Обычно она приходит из имён файлов скриншотов,
    // которые игрок делает в рейде, а здесь её рисует sim.ts. Дальше разницы нет: карта, стрелка,
    // путь по сетке и перестроение маршрута под позицию работают с этой позицией как обычно.
    /** Маршрут, по которому водим симулятор: рейд сессии, иначе выбранный (или лучший) из плана. */
    const simRide = session?.raid ?? plan.raids[sel ?? plan.raids.find((r) => r.best)?.index ?? 0];
    const simCtxRef = useRef<{ ride?: Raid }>({});
    simCtxRef.current = { ride: simRide };

    /** Дошли до цели — снимаем её с маршрута. Только сессия: прогресс игрока не портим. */
    const simEatRef = useRef<(at: Vec3) => void>(() => {});
    simEatRef.current = (at) => {
        if (!session || !simCfg.eat) return;
        const hit = session.raid.steps.find((s) => !isDone(s) && !session.skipped.includes(s.stop.id) && Math.hypot(s.point.x - at.x, s.point.z - at.z) < 12);
        if (!hit) return;
        setSession((s) => (s && !s.skipped.includes(hit.stop.id) ? { ...s, skipped: [...s.skipped, hit.stop.id] } : s));
    };

    /** Один шаг: пройти speed*every метров к следующей точке пути. */
    const simTickRef = useRef<() => void>(() => {});
    simTickRef.current = () => {
        const s = simRef.current;
        if (!s || !gameMap || simCfg.mode === "manual") return;
        const next = simStep(s, simCfg, simCtxRef.current.ride, simCfg.speed * simCfg.every);
        simRef.current = next;
        setFix(simFix(next, mapKey));
        setSimView({ trail: next.trail, text: simText(next) });
        simEatRef.current(next.pos);
        if (next.done) {
            setSimOn(false);
            setSimView({ trail: next.trail, text: ui`${simText(next)} — прогон остановлен` });
        }
    };

    const startSim = () => {
        if (!gameMap) return;
        const around = simCfg.mode === "circle" || simCfg.mode === "wander" || simCfg.mode === "manual";
        const b = gameMap.display.bounds;
        const from =
            (around ? visibleFix?.position ?? simRide?.spawn : simRide?.spawn ?? visibleFix?.position) ??
            simRide?.steps[0]?.point ??
            // в ручном режиме идти не по чему — ставим игрока в центр карты, дальше он сам куда захочет
            (simCfg.mode === "manual" ? { x: (b[0][0] + b[1][0]) / 2, y: 0, z: (b[0][1] + b[1][1]) / 2 } : undefined);
        if (!from) {
            setRaidNote(ui("Симулятору негде идти: на этой карте нет маршрута и нет позиции игрока."));
            return;
        }
        const at = Date.now();
        if (realRaidActive && realRaidStart) {
            if (!raidSpawn || raidSpawn.raid !== realRaidStart || raidSpawn.mapKey !== mapKey) setRaidSpawn({ raid: realRaidStart, mapKey, pos: from, late: false });
        } else {
            // рейда в логах нет — начало и «спавн» подставляем сами, ровно как их даёт первый скриншот
            setSimRaid(at);
            setRaidSpawn({ raid: at, mapKey, pos: from, late: false });
            setPlanAnchor(null);
        }
        if (simCfg.inRaid && !session) {
            const i = plan.raids.findIndex((r) => r === simRide);
            if (i >= 0) startRaid(i);
        }
        const s = simStart(simCfg, session?.raid ?? simRide, from);
        simRef.current = s;
        setFix(simFix(s, mapKey));
        setSimView({ trail: s.trail, text: simText(s) });
        // «вручную» ходит только от рук человека, автостарт тут ни при чём
        const running = simCfg.mode !== "manual" && simCfg.autoStart;
        setSimOn(running);
        noteRoute(
            simCfg.mode === "manual"
                ? ui("Симулятор в ручном режиме: позицию ставь кликом по карте или перетаскиванием маркера")
                : running
                  ? ui("Симулятор движения: настоящие скриншоты пока игнорируются, позиция рисуется сама")
                  : ui("Симулятор сразу на паузе: шаг кнопкой «▸ Шаг» или позиция кликом по карте"),
        );
    };
    /** Пауза оставляет позицию и траекторию: можно шагать вручную или продолжить. */
    const pauseSim = () => setSimOn(false);
    const resumeSim = () => simRef.current && setSimOn(true);
    const stepSim = () => simRef.current && simTickRef.current();
    /**
     * Позицию поставили руками: клик по карте или перетаскивание маркера игрока. Клик даёт только x/z,
     * поэтому этаж оставляем тот, на котором стояли. Дальше разницы нет: позиция идёт в то же состояние,
     * что и разбор скриншота, значит перестроение маршрута отрабатывает по обычным правилам.
     */
    const placeSim = (p: Vec3) => {
        const s = simRef.current;
        if (!s || !gameMap) return;
        const next = simPlace(s, { ...p, y: s.pos.y });
        simRef.current = next;
        setFix(simFix(next, mapKey));
        setSimView({ trail: next.trail, text: simText(next) });
        simEatRef.current(next.pos);
    };
    const stopSim = () => {
        simRef.current = null;
        setSimOn(false);
        setSimView(undefined);
        setSimRaid(null);
        setFix(undefined);
    };

    useEffect(() => {
        if (!simOn || simCfg.mode === "manual") return;
        const id = setInterval(() => simTickRef.current(), Math.max(0.1, simCfg.every) * 1000);
        return () => clearInterval(id);
    }, [simOn, simCfg.every, simCfg.mode]);

    // сменилась карта — прогон по старой остановим, иначе позиции пойдут не про ту карту
    useEffect(() => {
        if (simRef.current) stopSim();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [mapKey]);

    // ---------- рейд по логам ----------
    const exitsHere = exitsLive || manual ? {names:[...allowedExtracts]} : null;
    const offerNote = !raidActive
        ? undefined
        : spawnHere
          ? `${anchor?.startHere ? ui("Маршрут от твоей позиции") : ui("Маршрут от точки спавна")} · ${exitsHere ? ui`выходы: ${exitsHere.names.join(", ") || ui("требуют проверки")}` : ui("дважды нажми O и сделай скриншот, чтобы подтвердить выходы")}`
          : ui`Сделай скриншот (${screenshotKey}) сразу после спавна — построю маршрут от точки спавна. Если перед этим дважды нажать O, учту только открытые тебе выходы.`;
    const offerDefault = spawnHere ? 0 : sel ?? plan.raids.find((r) => r.best)?.index ?? 0;
    const showRaidPrompt = !session && raidActive && raidStartLog !== promptedRaid;
    useEffect(() => {
        if (!showRaidPrompt) return;
        beep();
        if (typeof Notification !== "undefined" && Notification.permission === "granted" && document.hidden) {
            const n = new Notification(ui("Sherpa: рейд начался"), { body: ui`${gameMap?.name ?? ui("Карта")} — открыть навигатор?`, tag: "sherpa-raid" });
            n.onclick = () => {
                window.focus();
                n.close();
            };
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [showRaidPrompt, raidStartLog]);
    // выход из рейда (UserMatchOver в логе) — сессия закрывается сама
    useEffect(() => {
        const end = logState?.raidEnd;
        if (!session || !end || end < session.startedAt) return;
        const done = session.raid.steps.filter(isDone).length;
        setRaidNote(ui`Рейд завершён: выполнено ${done} из ${session.raid.steps.length} целей.`);
        setSession(undefined);
        hist.clear();
        pip?.close();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [logState?.raidEnd]);
    // десктоп: при начале рейда виджет открывается сам и предлагает маршрут прямо поверх игры
    useEffect(() => {
        if (desktop && showRaidPrompt && state.autoOverlay !== false) desktop.overlay.open();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [showRaidPrompt, raidStartLog]);

    // ---------- папки игры ----------
    const setLink = (w: Which, l: NavLink) => setLinks((s) => ({ ...s, [w]: l }));

    /** Десктоп: папки игры найдены автоматически (или выбраны вручную) — без запросов разрешений. */
    const applyDesktopPaths = useCallback((p: { screenshots: string | null; logs: string | null }) => {
        setHandles({ shots: p.screenshots ? desktopDir(p.screenshots) : undefined, logs: p.logs ? desktopDir(p.logs) : undefined });
        setLinks({
            shots: p.screenshots ? { status: "on", name: p.screenshots } : { status: "off", error: ui("Папка не найдена — сделай скриншот в игре или выбери папку вручную") },
            logs: p.logs ? { status: "on", name: p.logs } : { status: "off", error: ui("Игра не найдена — выбери папку Logs вручную") },
        });
    }, []);
    useEffect(() => {
        if (!desktop) return;
        desktop.paths.get().then(applyDesktopPaths);
        // клавиша скриншота — из настроек управления игры, если удастся прочитать
        desktop.paths.screenshotKey().then((k) => k && setState((st) => (st.screenshotKey ? st : { ...st, screenshotKey: k })));
        desktop.overlay.getState().then(setOvState);
        const off = desktop.overlay.onState(setOvState);
        return off;
    }, [applyDesktopPaths, setState]);

    useEffect(() => {
        if (desktop) return;
        (["shots", "logs"] as Which[]).forEach(async (w) => {
            const h = await loadHandle(w);
            if (!h) return;
            setHandles((s) => ({ ...s, [w]: h }));
            const ok = await ensurePermission(h, false);
            setLink(w, { status: ok ? "on" : "need-permission", name: h.name });
        });
    }, []);

    const connect = async (w: Which) => {
        if (desktop) {
            applyDesktopPaths(await desktop.paths.pick(w));
            return;
        }
        try {
            let h = handles[w];
            if (h && links[w].status === "need-permission") {
                if (!(await ensurePermission(h, true))) return;
            } else {
                h = await pickDirectory(w === "shots" ? "eft-screenshots" : "eft-logs");
                await saveHandle(w, h);
            }
            setHandles((s) => ({ ...s, [w]: h }));
            setLink(w, { status: "on", name: h.name });
        } catch (e) {
            if ((e as Error).name !== "AbortError") setLink(w, { status: "error", error: (e as Error).message });
        }
    };
    const disconnect = async (w: Which) => {
        if (desktop) {
            applyDesktopPaths(await desktop.paths.reset(w));
            return;
        }
        await saveHandle(w, undefined);
        setHandles((s) => ({ ...s, [w]: undefined }));
        setLink(w, { status: "off" });
    };

    /** Скриншот в рейде: первый — точка спавна; на картинке может быть список выходов (двойное O). */
    const onShotRef = useRef<(f: PlayerFix & { file: string }, dir: FileSystemDirectoryHandle) => void>(() => {});
    onShotRef.current = (f, dir) => {
        if (!raidActive || !raidStartLog || !gameMap) return;
        if (!raidSpawn || raidSpawn.raid !== raidStartLog || raidSpawn.mapKey !== mapKey) {
            // позже 4 минут после начала — это уже не спавн, но строить от текущего места всё равно правильно
            setRaidSpawn({ raid: raidStartLog, mapKey, pos: f.position, late: Date.now() - raidStartLog > 4 * 60_000 });
        }
        const map = gameMap;
        const raid = raidStartLog;
        (async () => {
            const file = await (await dir.getFileHandle(f.file)).getFile();
            const blob = file instanceof Blob ? file : new Blob([await (file as Blob).arrayBuffer()], { type: "image/png" });
            const names = await readExtractsFromShot(blob, map);
            if (!names) return;
            setExitsNote({ raid, mapKey: map.key, names });
        })().catch((e) => console.warn(ui("Выходы со скриншота:"), e));
    };

    useEffect(() => {
        const h = handles.shots;
        if (!h || links.shots.status !== "on") return;
        return watchScreenshots(
            h,
            (f) => {
                // пока идёт прогон симулятора, скриншоты игрока не нужны: позиция рисуется сама
                if (simRef.current) return;
                setFix({ ...f, mapKey: mapKeyRef.current });
                setLastShot(f.file);
                onShotRef.current(f, h);
            },
            (e) => setLink("shots", { status: "error", name: h.name, error: e.message }),
        );
    }, [handles.shots, links.shots.status]);

    useEffect(() => {
        const h = handles.logs;
        if (!h || links.logs.status !== "on") return;
        return watchLogs(h, setLogState, (e) => setLink("logs", { status: "error", name: h.name, error: e.message }));
    }, [handles.logs, links.logs.status]);

    // ---------- квесты из логов ----------
    const [syncNote, setSyncNote] = useState<string>();
    const [historyProgress, setHistoryProgress] = useState<string>();
    const describeSync = (s: SyncSummary) =>
        [s.started && ui`взято ${s.started}`, s.finished && ui`выполнено ${s.finished}`, s.failed && ui`провалено ${s.failed}`, s.inferred && ui`по цепочкам +${s.inferred}`]
            .filter(Boolean)
            .join(", ");
    const applyEvents = useCallback(
        (events: LogState["taskEvents"], fromScratch: boolean) => {
            if (!bundle) return;
            setState((st) => {
                const me = st.players.find((p) => p.id === st.activePlayer) ?? st.players[0];
                const since = fromScratch ? 0 : st.logSync?.[st.mode] ?? 0;
                const r = applyTaskEvents(bundle, me, events, st.mode, since);
                const total = r.summary.started + r.summary.finished + r.summary.failed + r.summary.inferred;
                if (!total && r.last === since) return st;
                if (total) setSyncNote(`${me.name}: ${describeSync(r.summary)} (${new Date().toLocaleTimeString(document.documentElement.lang)})`);
                return { ...st, players: st.players.map((p) => (p.id === me.id ? r.player : p)), logSync: { ...st.logSync, [st.mode]: r.last } };
            });
        },
        [bundle, setState],
    );
    useEffect(() => {
        if (state.autoSync === false || !logState?.taskEvents.length) return;
        applyEvents(logState.taskEvents, false);
    }, [logState?.taskEvents, state.autoSync, applyEvents]);
    const syncHistory = async () => {
        const h = handles.logs;
        if (!h) return;
        try {
            const events = await scanTaskHistory(h, (d, t) => setHistoryProgress(ui`читаю логи: ${d} из ${t}`));
            setHistoryProgress(undefined);
            if (!events.length) {
                setSyncNote(ui("В логах не нашлось событий квестов."));
                return;
            }
            applyEvents(events, true);
        } catch (e) {
            setHistoryProgress(undefined);
            setSyncNote(ui("Ошибка чтения логов: ") + (e as Error).message);
        }
    };
    const applyScanned = (playerId: string, ids: string[]) => {
        const p = state.players.find((x) => x.id === playerId);
        if (!bundle || !p) return "";
        const r = applyActiveList(bundle, p, ids);
        setState((st) => ({ ...st, players: st.players.map((x) => (x.id === playerId ? r.player : x)) }));
        return ui`${p.name}: активных ${ids.length} (новых ${r.added}), выполнено по цепочкам +${r.inferred}`;
    };

    // режим PvP/PvE — по логам
    useEffect(() => {
        const m = logState?.sessionMode;
        if (!autoMap || (m !== "pve" && m !== "regular")) return;
        setState((s) => (s.mode === m ? s : { ...s, mode: m }));
    }, [logState?.sessionMode, autoMap, setState]);

    // карта из логов
    useEffect(() => {
        if (!autoMap || !logState?.mapNameId || !bundle) return;
        const m = bundle.maps.find((x) => x.variants.some((v) => v.nameId.toLowerCase() === logState.mapNameId!.toLowerCase()));
        if (m && m.key !== mapKeyRef.current) setState((s) => ({ ...s, mapKey: m.key }));
    }, [logState?.mapNameId, autoMap, bundle, setState]);

    // ---------- окно поверх игры ----------
    const openPip = async () => {
        if (desktop) {
            await desktop.overlay.open();
            return;
        }
        // Chrome/Edge: окно Picture-in-Picture всегда поверх остальных.
        // Если недоступно — обычное всплывающее окно (закрепить поверх: PowerToys, Win+Ctrl+T).
        let w: Window | null = null;
        try {
            w = (await window.documentPictureInPicture?.requestWindow({ width: 340, height: 620 })) ?? null;
        } catch {
            w = null;
        }
        if (!w) w = window.open("", "sherpa-hud", "popup,width=340,height=640");
        if (!w) {
            alert(ui("Браузер заблокировал окно. Разреши всплывающие окна для этого сайта."));
            return;
        }
        w.document.head.innerHTML = "";
        for (const sheet of Array.from(document.styleSheets)) {
            try {
                const style = w.document.createElement("style");
                style.textContent = Array.from(sheet.cssRules).map((r) => r.cssText).join("\n");
                w.document.head.appendChild(style);
            } catch {
                if (sheet.href) {
                    const link = w.document.createElement("link");
                    link.rel = "stylesheet";
                    link.href = sheet.href;
                    w.document.head.appendChild(link);
                }
            }
        }
        w.document.title = ui("Sherpa · навигатор");
        w.document.body.className = "pip";
        w.addEventListener("pagehide", () => setPip(null));
        setPip(w);
    };

    const doFocus = useCallback((position: Vec3) => setFocus({ position, seq: Date.now(), mapKey: mapKeyRef.current }), []);
    const toggleObjectiveOne = useCallback((pid: string, oid: string) => setObjective([pid], oid, "toggle"), [setObjective]);
    const [detailSel, setDetailSel] = useState<{ raid: number; stopId: string }>();
    const sessionRef = useRef(session);
    sessionRef.current = session;
    const onSelectStop = useCallback(
        (stopId: string, raid: number) => {
            if (!sessionRef.current) {
                setSelectedRaid((s) => ({ ...s, [mapKeyRef.current]: raid }));
                setDetailSel({ raid, stopId });
            }
            setTab(sessionRef.current ? "nav" : "raids");
        },
        [setSelectedRaid, setTab],
    );
    const visibleFix = fix && fix.mapKey === mapKey ? fix : undefined;
    // После последней цели учитываем текущую позицию, а не предполагаемый конец плана.
    const exitOrigin = remaining.at(-1)?.point ?? visibleFix?.position ?? session?.raid.steps.at(-1)?.point;
    const sessionId = session?.startedAt;
    const raidIndex = session?.raid.index;
    useEffect(() => {
        if (sessionId === undefined || raidIndex === undefined || !gameMap) return;
        const forced = extractOverride[mapKey]?.[raidIndex];
        const transit = gameMap.transits.find(e=>e.name===forced);
        const options = transit ? [transit] : gameMap.extracts.filter(e=>e.faction !== "scav" &&
            allowedExtracts.has(e.name) && (!forced || forced===e.name));
        let cancelled = false;
        const choose = (exit?: typeof options[number]) => {
            if (cancelled) return;
            setSession(s=>!s || s.startedAt!==sessionId || s.raid.extract===exit ? s : {
                ...s,raid:{...s.raid,extract:exit,sections:undefined,legs:undefined,approximate:undefined},
            });
        };
        // Сбрасываем недоступную точку сразу, даже если пересчёт маршрута затянется.
        setSession(s=>s?.startedAt===sessionId && s.raid.extract && !options.includes(s.raid.extract)
            ? {...s,raid:{...s.raid,extract:undefined,sections:undefined,legs:undefined,approximate:undefined}} : s);
        if (!exitOrigin || !options.length) choose(options[0]);
        else if (!svc) choose(options.sort((a,b)=>straightDist(exitOrigin,a.position)-straightDist(exitOrigin,b.position))[0]);
        else svc.matrix([exitOrigin,...options.map(e=>e.position)]).then(({dist})=>{
            let best = Infinity;
            let exit;
            for (const [i,option] of options.entries()) {
                if (dist[i+1]<best) {
                    best=dist[i+1];
                    exit=option;
                }
            }
            choose(exit);
        }).catch(()=>choose());
        return ()=>{cancelled=true;};
    },[sessionId,raidIndex,exitOrigin,gameMap,svc,extractOverride,mapKey,allowedExtracts]);

    /** Сообщение о перестроении: в окне (пока не скроют) и в виджете (само гаснет — игрок мог не посмотреть). */
    const noteRoute = (text: string) => {
        setRaidNote(text);
        setRouteNote(text);
    };
    useEffect(() => {
        if (!routeNote) return;
        const t = setTimeout(() => setRouteNote(undefined), 45_000);
        return () => clearTimeout(t);
    }, [routeNote]);

    // Ctrl+Z / Ctrl+Y — отменить и вернуть статус цели. Только в рейде и только когда курсор не в поле
    // ввода. В Electron Ctrl+Shift+Z обрабатывает глобальная команда отмены.
    const raidUndoRef = useRef({ undo: undoRaid, redo: redoRaid });
    raidUndoRef.current = { undo: undoRaid, redo: redoRaid };
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
            if (desktop && e.shiftKey) return;
            const k = e.code === "KeyZ" ? "z" : e.code === "KeyY" ? "y" : e.key.toLowerCase();
            if (k !== "z" && k !== "y") return;
            const el = e.target as HTMLElement | null;
            if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable)) return;
            if (!sessionRef.current) return;
            const { undo, redo } = raidUndoRef.current;
            const moved = k === "y" || e.shiftKey ? redo() : undo();
            if (moved) e.preventDefault();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, []);

    // рейд закончился — вкладка «В рейде» снова закрыта (она всегда видна, но вне рейда недоступна)
    useEffect(() => {
        if (!session && tab === "inraid") setTab("quests");
    }, [session, tab, setTab]);

    // ---------- маршрут под текущую позицию ----------
    // Игрок идёт по карте, и порядок целей (как и то, к какой из нескольких вести) должен считаться
    // от него, а не от спавна. Но не на каждом скриншоте: пороги, когда перестроение действительно
    // нужно, — в replan.ts (шум координат + дорогой пересчёт путей по сетке).
    // Если игрок встал рядом с непроверенным местом цели (у цели таких мест может быть несколько),
    // активной делаем именно эту цель — пороги NEAR_* тоже в replan.ts.
    useEffect(() => {
        if (session || !gameMap || !spawnHere || !anchor || !visibleFix || !raidStartLog) return;
        const at = visibleFix.position;
        const saved = planAnchor && planAnchor.raid === raidStartLog && planAnchor.mapKey === mapKey ? planAnchor : null;
        const shape = (r: Raid | undefined, start: Vec3) => ({ from: start, points: r?.steps.map((s) => s.point) ?? [], exit: r?.extract?.position });
        // план от старой точки и план от новой — сравниваем оба, уже стоя в новой точке
        const was = planWithSpawn(gameMap, stops, raidSettings, anchor.pos, extractOverride[mapKey], allowedExtracts).raids[0];
        const now = planWithSpawn(gameMap, stops, raidSettings, at, extractOverride[mapKey], allowedExtracts).raids[0];
        // встал рядом с местом цели, к которому план ведёт не первым, — план должен повести к нему сразу,
        // пороги «отошёл на MOVE_M» и пауза между перестроениями тут только помешали бы
        const jump = approachJump(now?.steps ?? [], at);
        if (jump && straightDist(anchor.pos, at) < 0.5) return; // якорь уже здесь: перестроить нечего, состояние не гоняем
        if (!jump) {
            if (movedFrom(anchor.pos, at) < MOVE_M) return;
            if (saved && Date.now() - saved.at < COOLDOWN_MS) return;
        }
        const cmp = worthReordering(shape(was, at), shape(now, at));
        if (!jump && !cmp.yes) return;
        setPlanAnchor({ raid: raidStartLog, mapKey, pos: at, at: Date.now() });
        const nearName = jump ? now.steps[jump.index]?.stop.task.name : undefined;
        noteRoute(
            nearName
                ? ui`Ты у места цели «${nearName}» — план пересчитан от этой точки`
                : cmp.savedM >= 1
                  ? ui`Маршрут перестроен под твою позицию: стало короче на ~${Math.round(cmp.savedM)} м (по прямой)`
                  : ui("Маршрут перестроен под твою позицию: из неё целей влезает больше"),
        );
    }, [session, gameMap, spawnHere, anchor, visibleFix, raidStartLog, planAnchor, stops, raidSettings, extractOverride, mapKey, allowedExtracts, setPlanAnchor]);

    // Шли по маршруту, позиция обновилась — перестраиваем его остаток от игрока
    const replanRef = useRef<{ key: number; pos?: Vec3; at: number }>({ key: 0, at: 0 });
    useEffect(() => {
        if (!session || !visibleFix) return;
        const key = session.startedAt;
        const seen = replanRef.current.key === key ? replanRef.current : { key, at: 0 };
        const at = visibleFix.position;
        const pending = (s: RaidStep) => !isDone(s) && !session.skipped.includes(s.stop.id);
        // Подошёл к другому месту цели — перестраиваем сразу: пороги «отошёл на MOVE_M» и пауза между
        // перестроениями здесь только мешают (иначе, встав рядом с целью, придётся ждать минуту).
        const jump = approachJump(session.raid.steps.filter(pending), at);
        if (!jump) {
            if (movedFrom(seen.pos, at) < MOVE_M) return;
            if (Date.now() - seen.at < COOLDOWN_MS) return;
        }
        // отсчёт времени целей — от начала рейда в логах (он точнее момента нажатия «Начать»)
        const clock = logState?.raidStart && logState.raidStart > session.startedAt - 10 * 60_000 ? logState.raidStart : session.startedAt;
        const r = rerouteFrom(session.raid, at, pending, raidSettings, (Date.now() - clock) / 1000);
        // позицию фиксируем и когда перестроение не потребовалось: иначе одна и та же проверка на каждом шуме
        // (переключение цели паузу между перестроениями не тратит — оно и так по факту перестроение)
        replanRef.current = { key, pos: at, at: jump ? seen.at : Date.now() };
        if (!r) return;
        setSession((s) => (s && s.startedAt === key ? { ...s, raid: r.raid } : s));
        noteRoute(
            r.switchedTo
                ? ui`Активная цель — «${r.switchedTo}»: ведём к месту, рядом с которым ты встал${r.savedM >= 1 ? ui`, и маршрут от него ближе на ~${Math.round(r.savedM)} м` : ""}`
                : ui`Остаток маршрута перестроен от твоей позиции: стало короче на ~${Math.round(r.savedM)} м (по прямой)`,
        );
    }, [session, visibleFix, isDone, raidSettings, logState?.raidStart]);

    // Путь для навигатора: по общей сетке, а у цели (≤140 м) — подробный, через двери и лестницы.
    const [routeGuide, setGuide] = useState<Guide>();
    const goal = target?.point ?? session?.raid.extract?.position;
    const blocked: Guide = { blocked: true, points: [], length: 0 };
    const guide = routeGuide ?? (visibleFix && goal && gameMap && indoor(gameMap.display) && routeMode === "real"
        ? { ...blocked, pending: navStatus === "loading" || !!svc } : undefined);
    useEffect(() => {
        if (!svc || !visibleFix || !goal || !gameMap) {
            setGuide(undefined);
            return;
        }
        let cancelled = false;
        (async () => {
            if (indoor(gameMap.display)) setGuide(undefined);
            const ov = await svc.path(visibleFix.position, goal);
            let result: Guide | undefined = ov ?? (indoor(gameMap.display) ? blocked : undefined);
            if (gameMap.display.svgPath && straightDist(visibleFix.position, goal) < 140) {
                const text = await loadSvgText(gameMap.display.svgPath);
                const d = await detailRoute(gameMap, text, visibleFix.position, goal, ov?.points ?? null);
                const floor = (p: typeof goal) => gameMap.display.layers.findIndex(l => l.svgLayer && l.extents && onLevel(p, l.extents));
                if (!d && (floor(visibleFix.position) >= 0 || floor(goal) >= 0)) result = blocked;
                if (d) result = { points: [...d.approach, ...(d.segments[0]?.points ?? [])], length: d.length, detail: d };
            }
            if (!cancelled) setGuide(result);
        })().catch(() => !cancelled && setGuide(blocked));
        return () => {
            cancelled = true;
        };
    }, [svc, visibleFix, goal, gameMap]);

    // Подробный путь к выбранной цели в режиме планирования (клик по точке).
    const [planDetail, setPlanDetail] = useState<{ stopId: string; route: DetailRoute | null; loading: boolean }>();
    // смена карты сбрасывает выбор точки и приближение к ней
    useEffect(() => {
        setDetailSel(undefined);
        setFocus(prev => prev?.mapKey === mapKey ? prev : undefined);
    }, [mapKey]);
    useEffect(() => {
        const raid = detailSel ? plan.raids[detailSel.raid] : undefined;
        const i = raid ? raid.steps.findIndex((st) => st.stop.id === detailSel!.stopId) : -1;
        if (!raid || i < 0 || !gameMap?.display.svgPath) {
            setPlanDetail(undefined);
            return;
        }
        const to = raid.steps[i].point;
        const from = i > 0 ? raid.steps[i - 1].point : raid.spawn ?? raid.extract?.position ?? to;
        // общий путь к этой точке — соответствующий отрезок рейда
        const legIdx = raid.spawn ? i : i - 1;
        const leg = raid.legs && legIdx >= 0 ? raid.legs[legIdx] : null;
        let cancelled = false;
        setPlanDetail({ stopId: detailSel!.stopId, route: null, loading: true });
        (async () => {
            const text = await loadSvgText(gameMap.display.svgPath!);
            let overview = leg;
            if (!overview && svc) overview = (await svc.path(from, to))?.points ?? null;
            const r = await detailRoute(gameMap, text, from, to, overview);
            if (!cancelled) setPlanDetail({ stopId: detailSel!.stopId, route: r, loading: false });
        })().catch(() => !cancelled && setPlanDetail({ stopId: detailSel!.stopId, route: null, loading: false }));
        return () => {
            cancelled = true;
        };
    }, [detailSel, plan, gameMap, svc]);
    const mapDetail = session ? guide?.detail : planDetail?.route ?? undefined;

    const mainRef = useRef<HTMLElement>(null);
    const startHudDrag = (e: React.PointerEvent) => {
        const box = (e.currentTarget as HTMLElement).closest(".hud-float") as HTMLElement | null;
        const main = mainRef.current;
        if (!box || !main) return;
        e.preventDefault();
        const m = main.getBoundingClientRect();
        const b = box.getBoundingClientRect();
        const dx = e.clientX - b.left;
        const dy = e.clientY - b.top;
        const move = (ev: PointerEvent) => {
            const x = Math.min(Math.max(0, ev.clientX - m.left - dx), m.width - b.width);
            const y = Math.min(Math.max(0, ev.clientY - m.top - dy), m.height - 40);
            box.style.left = x + "px";
            box.style.top = y + "px";
            box.style.right = "auto";
            box.style.bottom = "auto";
        };
        const up = () => {
            window.removeEventListener("pointermove", move);
            window.removeEventListener("pointerup", up);
            setHudPos({ x: parseFloat(box.style.left) || 0, y: parseFloat(box.style.top) || 0 });
        };
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up);
    };

    const hud =
        session && gameMap ? (
            <Hud
                map={gameMap}
                session={session}
                fix={visibleFix}
                target={target}
                remaining={remaining}
                extract={session.raid.extract}
                onDone={markDone}
                onSkip={skip}
                onEmpty={() => markEmpty()}
                onStop={stopRaid}
                raidStartFromLog={logState?.raidStart}
                guide={guide}
                compact={hudCompact}
                onToggleCompact={() => setHudCompact(!hudCompact)}
                screenshotKey={screenshotKey}
                sim={!!simView}
            />
        ) : null;

    // ---------- окно-виджет (десктоп): модель туда, действия оттуда ----------
    const lastSent = useRef("");
    useEffect(() => {
        if (!desktop) return;
        let m: OverlayModel = { kind: "idle" };
        if (session && gameMap) {
            const logStart = logState?.raidStart;
            const timerStart = logStart && logStart > session.startedAt - 10 * 60_000 ? logStart : session.startedAt;
            m = {
                kind: "hud",
                hud: computeHud({
                    map: gameMap,
                    raid: session.raid,
                    timerStart,
                    fix: visibleFix,
                    target,
                    remaining,
                    extract: session.raid.extract,
                    guide,
                    screenshotKey,
                    now: Date.now(),
                    emptied: session.emptied,
                    note: routeNote,
                    sim: !!simView,
                }),
            };
        } else if (showRaidPrompt && gameMap && raidStartLog) {
            m = { kind: "offer", offer: raidOffer(gameMap.name, raidStartLog, plan.raids, offerDefault, offerNote) };
        }
        const key = JSON.stringify(m);
        if (key === lastSent.current) return;
        lastSent.current = key;
        desktop.overlay.update(m);
    });
    const actionRef = useRef<(a: OverlayAction) => void>(() => {});
    actionRef.current = (a) => {
        if (a.type === "done") markDone();
        else if (a.type === "skip") skip();
        else if (a.type === "empty") markEmpty();
        else if (a.type === "undo") undoRaid();
        else if (a.type === "stop") stopRaid();
        else if (a.type === "start") {
            if (raidStartLog) setPromptedRaid(raidStartLog);
            startRaid(a.raid);
        } else if (a.type === "dismiss" && raidStartLog) setPromptedRaid(raidStartLog);
    };
    useEffect(() => (desktop ? desktop.overlay.onAction((a) => actionRef.current(a)) : undefined), []);

    const applyScannedRef = useRef(applyScanned);
    applyScannedRef.current = applyScanned;
    const shotsDir = links.shots.status === "on" ? handles.shots : undefined;
    const scanEl = useMemo(
        () => (bundle ? <QuestScan bundle={bundle} players={state.players} activePlayer={state.activePlayer} shotsDir={shotsDir} onApply={(p, ids) => applyScannedRef.current(p, ids)} /> : null),
        [bundle, state.players, state.activePlayer, shotsDir],
    );

    const mapPlan: RaidPlan = useMemo(() => (session ? { ...plan, raids: [{ ...session.raid, index: 0 }] } : plan), [session, plan]);

    // номера точек маршрута для карточек квестов — те же, что на карте
    const stopLabels = useMemo(() => {
        const m = new Map<string, StopLabel>();
        for (const r of mapPlan.raids) r.steps.forEach((st, i) => m.set(st.stop.objective.id, { label: `${r.index + 1}.${i + 1}`, color: r.color }));
        return m;
    }, [mapPlan]);
    const mapPlanRef = useRef(mapPlan);
    mapPlanRef.current = mapPlan;
    const pickStop = useCallback(
        (objectiveId: string) => {
            for (const r of mapPlanRef.current.raids) {
                const st = r.steps.find((s) => s.stop.objective.id === objectiveId);
                if (!st) continue;
                onSelectStop(st.stop.id, r.index);
                setFocus({ position: st.point, seq: Date.now(), mapKey: mapKeyRef.current });
                return;
            }
        },
        [onSelectStop],
    );

    return (
        <MarketContext.Provider value={marketCtx}>
        <div className="app">
            <header className={"topbar" + (desktop ? " desktop" : "")}>
                <div className="brand">
                    <span className="logo">SHERPA</span>
                    <span className="sub">{ui("квестовый проводник")}</span>
                </div>
                <div className="seg mode">
                    {(["regular", "pve"] as GameMode[]).map((m) => (
                        <button key={m} className={state.mode === m ? "on" : ""} onClick={() => setState({ ...state, mode: m })}>
                            {m === "regular" ? "PVP" : "PVE"}
                        </button>
                    ))}
                </div>
                <nav className="maps">
                    {bundle?.maps.map((m) => (
                        <button key={m.key} className={m.key === mapKey ? "on" : ""} onClick={() => setState({ ...state, mapKey: m.key })}>
                            {m.name}
                        </button>
                    ))}
                </nav>
                <div className="conn">
                    {(["shots", "logs"] as Which[]).map((w) => {
                        const l = links[w];
                        const label = w === "shots" ? ui("Скриншоты") : ui("Логи");
                        const hint =
                            l.status === "on"
                                ? ui`${label}: подключено`
                                : l.status === "need-permission"
                                  ? ui`${label}: браузер снова просит разрешение — нажми`
                                  : ui`${label}: не настроено — открыть мастер`;
                        return (
                            <button
                                key={w}
                                className={"conn-chip " + l.status}
                                title={hint}
                                onClick={() => (l.status === "need-permission" ? connect(w) : l.status !== "on" ? setShowSetup(true) : setTab("settings"))}
                            >
                                <span className="led" />
                                {label}
                                {l.status === "need-permission" && <small> {ui("· разрешить")}</small>}
                            </button>
                        );
                    })}
                    {session && <span className="conn-chip on raid">{ui("● в рейде")}</span>}
                </div>
                <UpdateBadge />
                <button className="setup-btn" onClick={() => setShowSetup(true)} title={ui("Первая настройка: папки игры, виджет, группа")}>
                    {ui("Мастер настройки")}
                </button>
                <WindowControls />
            </header>

            {error && <div className="fatal">{error}</div>}
            {!bundle && !error && <div className="fatal">{ui("Загрузка данных…")}</div>}

            {bundle && gameMap && gear && (
                <div className="shell">
                    <main ref={mainRef}>
                        <MapView
                            bundle={bundle}
                            map={gameMap}
                            plan={mapPlan}
                            selectedRaid={session ? 0 : sel}
                            doneStops={doneStops}
                            targetStop={target?.stop.id}
                            otherTasks={otherTasks}
                            showOther={showOther}
                            showExtracts={showExtracts}
                            showLabels={showLabels}
                            fix={visibleFix}
                            section={session ? guide?.sections?.[0] : undefined}
                            straight={routeMode === "straight"}
                            guide={session && !guide?.detail ? guide?.points : undefined}
                            detail={mapDetail}
                            follow={follow && !!session}
                            onTakeTask={takeTask}
                            focus={focus}
                            onCorrect={(id,p) => {
                                if (id) setChanges(prev => {
                                    const next = {...prev};
                                    if (p) next[id] = p; else delete next[id];
                                    return next;
                                });
                                setFocus(undefined);
                            }}
                            onSelectStop={onSelectStop}
                            onMarkEmpty={session ? markEmpty : undefined}
                            showHazards={showHazards}
                            availableExtracts={allowedExtracts}
                            simTrail={simView?.trail}
                            sim={!!simView}
                            onPlace={simView ? placeSim : undefined}
                        />
                        <div className="map-toggles">
                            <label className="check"><input type="checkbox" checked={showLabels} onChange={(e) => setShowLabels(e.target.checked)} /> {ui("районы")}</label>
                            <label className="check"><input type="checkbox" checked={showExtracts} onChange={(e) => setShowExtracts(e.target.checked)} /> {ui("выходы")}</label>
                            <label className="check"><input type="checkbox" checked={showOther} onChange={(e) => setShowOther(e.target.checked)} /> {ui("невзятые квесты")}</label>
                            <label className="check"><input type="checkbox" checked={showHazards} onChange={(e) => setShowHazards(e.target.checked)} /> {ui("опасности")}</label>
                        </div>
                        {hud && !pip && !(desktop && ovState.open) && (
                            <div className="hud-float" style={hudPos ? { left: hudPos.x, top: hudPos.y, right: "auto", bottom: "auto" } : undefined}>
                                {/* ручка перетаскивания — верхняя полоса HUD */}
                                <div onPointerDown={(e) => (e.target as HTMLElement).closest(".hud-top") && startHudDrag(e)}>{hud}</div>
                            </div>
                        )}
                        {showRaidPrompt && gameMap && raidStartLog && !(desktop && ovState.open) && (
                            <RaidPrompt
                                key={spawnHere ? "spawn" : "plain"}
                                mapName={gameMap.name}
                                startedAt={raidStartLog}
                                plan={plan}
                                note={offerNote}
                                defaultRaid={offerDefault}
                                onStart={(i, overlay) => {
                                    setPromptedRaid(raidStartLog);
                                    startRaid(i);
                                    if (overlay) openPip();
                                }}
                                onDismiss={() => setPromptedRaid(raidStartLog)}
                            />
                        )}
                        {raidNote && (
                            <div className="raid-prompt done" onClick={() => setRaidNote(undefined)}>
                                {raidNote} <span className="muted">{ui("(нажми, чтобы скрыть)")}</span>
                            </div>
                        )}
                    </main>
                    <aside>
                        <div className="tabs">
                            {(
                                [
                                    ["inraid", session ? ui("● В рейде") : ui("В рейде")],
                                    ["quests", ui("Квесты")],
                                    ["story", ui("Сюжет")],
                                    ["raids", ui`Рейды${plan.raids.length ? ` ${plan.raids.length}` : ""}`],
                                    ["loadout", ui("Снаряжение")],
                                    ["market", ui("Барахолка")],
                                    ["nav", session ? ui("● Навигатор") : ui("Навигатор")],
                                    ["players", ui("Группа")],
                                    ["settings", "⚙"],
                                ] as [Tab, string][]
                            ).map(([k, label]) => (
                                <button
                                    key={k}
                                    className={(tab === k ? "on" : "") + (k === "settings" ? " tab-icon" : "") + (k === "inraid" && session ? " raid-on" : "")}
                                    disabled={k === "inraid" && !session}
                                    title={k === "settings" ? ui("Настройки") : k === "inraid" && !session ? ui("Станет доступно, когда начнётся рейд") : undefined}
                                    aria-label={k === "settings" ? ui("Настройки") : undefined}
                                    onClick={() => setTab(k)}
                                >
                                    {label}
                                </button>
                            ))}
                        </div>
                        <div className="tab-scroll">
                            {(tab === "quests" || tab === "story") && (
                                <QuestsTab
                                    key={tab}
                                    storyView={tab === "story"}
                                    raid={raidActive ? raidStartLog : undefined}
                                    onTrack={(player,task,id) => setState(st => ({...st,players:st.players.map(p =>
                                        p.id !== player ? p : {...p,storyFocus:{...p.storyFocus,[task]:id}})}))}
                                    onStoryMap={(mapKey,position,edit) => {
                                        setState(st => ({...st,mapKey}));
                                        setFocus({mapKey,position,seq:Date.now(),edit});
                                    }}
                                    activePlayer={state.activePlayer}
                                    onPlanStoryStep={(task, objectiveId, mapKey) => {
                                        setState(st => ({
                                            ...st,
                                            mapKey,
                                            questPick: isPicked(task, st.questPick) ? st.questPick : togglePick(task, st.questPick),
                                            players: st.players.map(p => p.id !== st.activePlayer ? p : {
                                                ...p,
                                                tasks: { ...p.tasks, [task.id]: "active" },
                                                storyFocus: { ...p.storyFocus, [task.id]: objectiveId },
                                            }),
                                        }));
                                        setTab("raids");
                                    }}
                                    bundle={bundle}
                                    players={state.players}
                                    mapKey={mapKey}
                                    mapName={gameMap.name}
                                    setTaskStatus={setTaskStatus}
                                    toggleObjective={toggleObjectiveOne}
                                    onFocus={doFocus}
                                    scan={tab === "quests" ? scanEl : undefined}
                                    stopLabels={stopLabels}
                                    onPickStop={pickStop}
                                    pick={state.questPick}
                                    setPick={setQuestPick}
                                />
                            )}
                            {tab === "raids" && (
                                <RaidsTab
                                    bundle={bundle}
                                    map={gameMap}
                                    plan={plan}
                                    players={state.players}
                                    settings={raidSettings}
                                    setSettings={(s) => setState((st) => ({ ...st, raidSettings: s }))}
                                    selected={sel}
                                    setSelected={setSel}
                                    extractOverride={extractOverride[mapKey] ?? {}}
                                    setExtractOverride={(o) => setOverrides((all) => ({ ...all, [exitScope]: o }))}
                                    includeShoot={includeShoot}
                                    setIncludeShoot={setIncludeShoot}
                                    sideTasks={sideTasks}
                                    onStart={startRaid}
                                    onFocusStop={(id, r) => {
                                        setSel(r);
                                        setDetailSel(detailSel?.stopId === id ? undefined : { raid: r, stopId: id });
                                        const st = plan.raids[r]?.steps.find((s) => s.stop.id === id);
                                        if (st) doFocus(st.point);
                                    }}
                                    sessionRaid={session?.raid.name}
                                    routesState={routesState}
                                    routeMode={routeMode}
                                    setRouteMode={setRouteMode}
                                    availableExtracts={[...allowedExtracts]}
                                    exitsFromShot={!!exitsLive && !manual}
                                    activeRaid={raidActive || !!session}
                                    onEscape={(exit) => {
                                        const startedAt = Date.now();
                                        const scope = raidActive ? exitScope : [state.mode,mapKey,startedAt].join("/");
                                        setManualExits(prev=>({...prev,[scope]:[exit.name]}));
                                        setOverrides(prev=>({...prev,[scope]:{0:exit.name}}));
                                        setSession({startedAt,skipped:[],raid:{name:"Эвакуация",index:0,color:"#a6d58a",steps:[],
                                            extract:exit,shared:0,travelSec:0,totalSec:0,taskSec:0}});
                                        hist.clear();
                                        setTab("inraid");
                                    }}
                                    manual={!!manual}
                                    setAvailableExtracts={(list) => setManualExits(prev => {
                                        const next = {...prev};
                                        if (list) next[exitScope] = list;
                                        else delete next[exitScope];
                                        return next;
                                    })}
                                    detail={planDetail}
                                />
                            )}
                            {tab === "loadout" && <section className="squad-box">
                                <div className="panel-title">{ui("Эвакуация ·")} {gameMap.name}</div>
                                {gameMap.extracts.filter(e=>e.faction!=="scav" && !ordinary(gameMap,e) &&
                                    (allowedExtracts.has(e.name) || !allowedExtracts.size)).map(e=>
                                    <p key={e.name}>{pointName(e)} · <span className="exit-condition">{exitNote(gameMap,e,bundle.items)}</span></p>)}
                                <button onClick={()=>setTab("raids")}>{ui("Проверить выходы ·")} {allowedExtracts.size} {ui("выбрано")}</button>
                            </section>}
                            {tab === "inraid" && session && <button className="exit-shortcut" onClick={()=>setTab("raids")}>
                                {session.raid.extract ? ui("Выход · ")+pointName(session.raid.extract) : ui("Подтвердить выход")} ↗
                            </button>}
                            {tab === "loadout" && <LoadoutTab bundle={bundle} loadout={gear} mapName={gameMap.name} />}
                            {tab === "market" && (
                                <MarketTab
                                    mode={state.mode}
                                    onRefresh={async () => {
                                        if (market) setMarket(await refreshMarket(market));
                                    }}
                                    setIntel={(b) => setState((st) => ({ ...st, intelCenter: b }))}
                                    shotsDir={links.shots.status === "on" ? handles.shots : undefined}
                                />
                            )}
                            {tab === "nav" && (
                                <>
                                    {hud && pip && <div className="hud-inline">{hud}</div>}
                                    <NavigatorTab
                                        shots={links.shots}
                                        logs={links.logs}
                                        openSettings={() => setTab("settings")}
                                        follow={follow}
                                        setFollow={setFollow}
                                        autoMap={autoMap}
                                        setAutoMap={setAutoMap}
                                        pipOpen={desktop ? ovState.open : !!pip}
                                        openPip={openPip}
                                        pipSupported={true}
                                        sessionActive={!!session}
                                        autoOverlay={state.autoOverlay !== false}
                                        setAutoOverlay={(b) => setState((st) => ({ ...st, autoOverlay: b }))}
                                        overlay={ovState}
                                    />
                                </>
                            )}
                            {tab === "inraid" && gameMap && bundle && (
                                <InRaidTab
                                    session={session}
                                    bundle={bundle}
                                    players={state.players}
                                    mapKey={mapKey}
                                    mapName={gameMap.name}
                                    target={target}
                                    activity={hist.entries()}
                                    canUndo={hist.canUndo}
                                    canRedo={hist.canRedo}
                                    undoLabel={hist.undoLabel}
                                    redoLabel={hist.redoLabel}
                                    onUndo={undoRaid}
                                    onRedo={redoRaid}
                                    onRevert={revertRaid}
                                    onObjective={markObjective}
                                    onDoneStop={doneStop}
                                    onSkipStop={skipStop}
                                    onEmptyStop={(stopId) => markEmpty(stopId)}
                                    onFocus={doFocus}
                                    onStop={stopRaid}
                                />
                            )}
                            {tab === "settings" && (
                                <SettingsTab
                                    shots={links.shots}
                                    logs={links.logs}
                                    connectShots={() => connect("shots")}
                                    connectLogs={() => connect("logs")}
                                    disconnect={disconnect}
                                    fix={fix}
                                    log={logState}
                                    meName={(state.players.find((x) => x.id === state.activePlayer) ?? state.players[0]).name}
                                    autoSync={state.autoSync !== false}
                                    setAutoSync={(b) => setState((st) => ({ ...st, autoSync: b }))}
                                    onSyncHistory={syncHistory}
                                    syncNote={syncNote}
                                    historyProgress={historyProgress}
                                    screenshotKey={state.screenshotKey ?? ""}
                                    setScreenshotKey={(k) => setState((st) => ({ ...st, screenshotKey: k }))}
                                    onDataUpdated={() => setDataRev((n) => n + 1)}
                                    players={state.players}
                                    activePlayer={state.activePlayer}
                                    onResetProgress={(id) =>
                                        setState((st) => ({
                                            ...st,
                                            players: st.players.map((x) => (id === null || x.id === id ? { ...x, tasks: {}, objectivesDone: {} } : x)),
                                            // события логов текущей сессии применятся заново
                                            logSync: undefined,
                                        }))
                                    }
                                    sim={{
                                        cfg: simCfg,
                                        setCfg: setSimCfg,
                                        on: simOn,
                                        has: !!simRef.current,
                                        text: simView?.text,
                                        onStart: startSim,
                                        onPause: pauseSim,
                                        onResume: resumeSim,
                                        onStep: stepSim,
                                        onStop: stopSim,
                                    }}
                                />
                            )}
                            {tab === "players" && <PlayersTab bundle={bundle} state={state} setState={setState} />}
                        </div>
                        <footer>
                            {ui("Встроенные квесты · данные карт")} <a href="https://tarkov.dev" target="_blank" rel="noreferrer">tarkov.dev</a> {ui("от")} {new Date(bundle.generatedAt).toLocaleDateString(document.documentElement.lang)}{" "}
                            {ui("· карты")}{" "}
                            <a href="https://github.com/the-hideout/tarkov-dev-svg-maps" target="_blank" rel="noreferrer">tarkov-dev-svg-maps</a> (CC BY-NC-SA 4.0)
                        </footer>
                    </aside>
                </div>
            )}
            {pip && hud && createPortal(hud, pip.document.body)}
            {showSetup && (
                <SetupWizard
                    state={state}
                    setState={setState}
                    shots={links.shots}
                    logs={links.logs}
                    connect={connect}
                    log={logState}
                    lastShot={lastShot}
                    onSyncHistory={syncHistory}
                    historyProgress={historyProgress}
                    syncNote={syncNote}
                    screenshotKey={screenshotKey}
                    overlayOpen={ovState.open}
                    onClose={() => {
                        setShowSetup(false);
                        setState((s) => ({ ...s, setupDone: true }));
                    }}
                />
            )}
            <PriceTip />
        </div>
        </MarketContext.Provider>
    );
}
