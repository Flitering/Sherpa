import { ui } from "../lib/i18n";
import { memo, useId, useMemo } from "react";
import { useSticky } from "../lib/sticky";
import type { Bundle, Objective, Player, Task, TaskStatus, Vec3 } from "../types";
import { isAvailable, isPicked, isStoryTask, objectivePoints, OBJECTIVE_LABEL, taskOnMap, togglePick, type QuestPick } from "../lib/quests";
import ItemIcon from "./ItemIcon";
import { EndingGuide } from "./StoryGuide";
import StorySteps from "./StorySteps";

type Scope = "map" | "all";
type Filter = "available" | "all";

/** Номер точки маршрута для цели: «2.3» — рейд 2, точка 3 (как на карте). */
export interface StopLabel {
    label: string;
    color: string;
}

interface Props {
    storyView?: boolean;
    raid?: number;
    onTrack: (player:string,task:string,id:string) => void;
    onStoryMap: (map:string,p:Vec3,edit:string) => void;
    activePlayer: string;
    onPlanStoryStep: (task: Task, objectiveId: string, mapKey: string) => void;
    /** Блок распознавания заданий со скриншота. */
    scan?: React.ReactNode;
    bundle: Bundle;
    players: Player[];
    mapKey: string;
    mapName: string;
    /** objectiveId → номер точки маршрута на карте. */
    stopLabels: Map<string, StopLabel>;
    setTaskStatus: (playerId: string, taskId: string, s: TaskStatus | undefined) => void;
    toggleObjective: (playerId: string, objectiveId: string) => void;
    onFocus: (p: Vec3) => void;
    /** Показать точку маршрута этой цели на карте (выбрать рейд и построить подробный путь). */
    onPickStop: (objectiveId: string) => void;
    /** Квесты, которые учитываются на карте, в рейдах и путях. */
    pick?: QuestPick;
    setPick: (p: QuestPick) => void;
}

const PRESETS: [QuestPick["base"], string][] = [
    ["all", "Все"],
    ["story", "Только сюжетные"],
    ["none", "Не выбрано"],
];

const NEXT: Record<string, TaskStatus | undefined> = { none: "active", active: "done", done: undefined };
const STATUS_TITLE = { none: "не взят", active: "активен", done: "выполнен" };

const PAGE = 60;

export default memo(QuestsTab);

/** Условие открытия квеста вместо «ур. 0»: уровень, торговец, сюжет. */
export function unlockText(task: Task, bundle: Bundle): string {
    if (task.noData) return ui("условия пока неизвестны");
    const parts: string[] = [];
    if (task.minPlayerLevel > 0) parts.push(ui`ур. ${task.minPlayerLevel}`);
    for (const r of task.traderReq ?? []) {
        const name = bundle.traders[r.trader]?.name ?? ui("торговец");
        parts.push(r.type === "level" ? `${name} L${r.value}` : ui`${name}: репутация ${r.value}`);
    }
    if (task.story) parts.push(ui("по сюжету"));
    if (!parts.length) parts.push(task.requires.length ? ui("после предыдущих") : ui("сразу"));
    return parts.join(" · ");
}

function QuestsTab(props: Props) {
    const { bundle, players, mapKey, storyView } = props;
    const labelId = useId();
    const prefix = storyView ? "storyQuests" : "quests";
    const [scope, setScope] = useSticky<Scope>("quests.scope", "map");
    const [savedFilter, setFilter] = useSticky<Filter | "active">(`${prefix}.filter`, "all");
    const filter: Filter = savedFilter === "available" ? "available" : "all";
    const [q, setQ] = useSticky(`${prefix}.q`, "");
    const [wasStoryOnly] = useSticky("quests.storyOnly", false);
    const [showStory, setShowStory] = useSticky("quests.showStory", true);
    const [showTrader, setShowTrader] = useSticky("quests.showTrader", !wasStoryOnly);
    const [open, setOpen] = useSticky<string | null>(`${prefix}.open`, null);
    // длинный список рисуем частями — 500 карточек сразу заметно тормозят
    const [limit, setLimit] = useSticky(`${prefix}.limit`, PAGE);

    const list = useMemo(() => {
        const query = q.trim().toLowerCase();
        const matches = bundle.tasks
            .filter((t) => isStoryTask(t) ? storyView || showStory : !storyView && showTrader)
            .filter((t) => storyView || scope === "all" || taskOnMap(t, mapKey))
            .filter((t) => filter === "all" || players.some((p) => p.tasks[t.id] === "active" || isAvailable(t, p)))
            .filter((t) => !query || t.name.toLowerCase().includes(query) || t.scanNames?.some(alias => alias.toLowerCase().includes(query)) || bundle.traders[t.trader]?.name.toLowerCase().includes(query));
        // Сюжетные главы идут в порядке справочника.
        return storyView ? matches : matches.sort((a, b) => a.minPlayerLevel - b.minPlayerLevel || a.name.localeCompare(b.name));
    }, [bundle, players, scope, filter, q, mapKey, storyView, showStory, showTrader]);
    // в сюжетной вкладке цифра «в плане» относится только к главам, иначе она непонятна
    const pickedCount = useMemo(
        () => bundle.tasks.filter((t) => (!storyView || isStoryTask(t)) && isPicked(t, props.pick)).length,
        [bundle, props.pick, storyView],
    );
    const pickTotal = useMemo(() => bundle.tasks.filter((t) => !storyView || isStoryTask(t)).length, [bundle, storyView]);
    const pickBase = props.pick?.base ?? "all";
    const pickPure = !props.pick || (!props.pick.on.length && !props.pick.off.length);

    return (
        <div className="tab quest-tab">
            {!storyView && (
                <div className="quest-controls" role="group" aria-labelledby={`${labelId}-maps`}>
                    <span id={`${labelId}-maps`} className="quest-control-label">{ui("Карты")}</span>
                    <div className="seg">
                        <button className={scope === "map" ? "on" : ""} aria-pressed={scope === "map"} onClick={() => setScope("map")}>{props.mapName}</button>
                        <button className={scope === "all" ? "on" : ""} aria-pressed={scope === "all"} onClick={() => setScope("all")}>{ui("Все карты")}</button>
                    </div>
                </div>
            )}
            <div className="quest-filter-row">
                <div className="quest-controls" role="group" aria-labelledby={`${labelId}-availability`}>
                    <span id={`${labelId}-availability`} className="quest-control-label">{ui("Доступность квестов")}</span>
                    <div className="seg">
                        <button className={filter === "all" ? "on" : ""} aria-pressed={filter === "all"} onClick={() => setFilter("all")}>{ui("Все")}</button>
                        <button className={filter === "available" ? "on" : ""} aria-pressed={filter === "available"} onClick={() => setFilter("available")}>{ui("Доступные")}</button>
                    </div>
                </div>
                {!storyView && (
                    <div className="quest-controls" role="group" aria-labelledby={`${labelId}-types`}>
                        <span id={`${labelId}-types`} className="quest-control-label">{ui("Типы квестов")}</span>
                        <div className="seg">
                            <button className={showStory ? "on" : ""} aria-pressed={showStory} onClick={() => setShowStory((shown) => !shown)}>{ui("Сюжетные")}</button>
                            <button className={showTrader ? "on" : ""} aria-pressed={showTrader} onClick={() => setShowTrader((shown) => !shown)}>{ui("Квесты торговцев")}</button>
                        </div>
                    </div>
                )}
            </div>
            <div className="quest-controls" role="group" aria-labelledby={`${labelId}-plan`} title={ui("Только выбранные квесты показываются на карте, в рейдах и путях")}>
                <div className="quest-control-label quest-plan-heading">
                    <span id={`${labelId}-plan`}>{ui("В плане")}</span>
                    <span className="quest-plan-count">{pickedCount} {ui("из")} {pickTotal}{storyView ? ui(" сюжетных") : ""}</span>
                </div>
                <div className="seg">
                    {PRESETS.map(([base, label]) => (
                        <button key={base} className={pickPure && pickBase === base ? "on" : ""} onClick={() => props.setPick({ base, on: [], off: [] })}>
                            {ui(label)}
                        </button>
                    ))}
                </div>
            </div>
            {props.scan}
            <input className="search" placeholder={ui("Поиск по названию или торговцу")} value={q} onChange={(e) => setQ(e.target.value)} />
            <div className="legend">
                {players.map((p, i) => (
                    <span key={p.id} style={{ color: p.color }}>
                        <b>{i + 1}</b> — {p.name}
                    </span>
                ))}
                <span className="muted">{ui("· кнопка игрока: не взят → ▶ активен → ✓ выполнен")}</span>
            </div>
            {list.length === 0 && <p className="empty">{ui("Ничего не найдено.")}</p>}
            {storyView && <EndingGuide key={players[0]?.id} player={players[0]?.id ?? "me"} />}
            {list.slice(0, limit).map((t) => (
                <TaskCard
                    key={t.id}
                    task={t}
                    {...props}
                    open={open === t.id}
                    onToggle={() => setOpen(open === t.id ? null : t.id)}
                    picked={isPicked(t, props.pick)}
                    onTogglePick={() => props.setPick(togglePick(t, props.pick))}
                />
            ))}
            {list.length > limit && (
                <button className="wide" onClick={() => setLimit(limit + PAGE)}>
                    {ui("Показать ещё (")}{list.length - limit})
                </button>
            )}
        </div>
    );
}

function TaskCard({
    task,
    bundle,
    players,
    mapKey,
    open,
    onToggle,
    setTaskStatus,
    toggleObjective,
    onFocus, onStoryMap, onTrack, raid, activePlayer, onPlanStoryStep,
    stopLabels,
    onPickStop,
    picked,
    onTogglePick,
}: Props & { task: Task; open: boolean; onToggle: () => void; picked: boolean; onTogglePick: () => void }) {
    const trader = bundle.traders[task.trader];
    const mapName = task.map ? bundle.maps.find((m) => m.key === task.map)?.name : undefined;
    const labels = task.objectives.map((o) => stopLabels.get(o.id)).filter(Boolean) as StopLabel[];
    // есть ли у целей координаты хотя бы где-нибудь — без них квест не попадает в маршрут
    const hasPoints = task.objectives.some((o) => !!o.zones?.length || !!o.locations?.length);
    // ключи квеста, которых нет в самих целях (там они показаны у цели)
    const objKeys = new Set(task.objectives.flatMap((o) => o.keys?.flat() ?? []));
    const keys = task.neededKeys.filter((k) => !k.keys.every((id) => objKeys.has(id)));
    // выданные ключи уже показаны среди ключей
    const givenKeys = new Set(task.neededKeys.filter((k) => k.given).flatMap((k) => k.keys));
    const startItems = (task.startItems ?? []).filter((s) => !givenKeys.has(s.item));
    const conflicts = task.conditions?.conflicts?.map(id => bundle.tasks.find(t => t.id === id)?.name).filter(Boolean);
    const prereq = task.requires
        .filter((r) => r.status.includes("complete"))
        .map((r) => bundle.tasks.find((t) => t.id === r.task)?.name)
        .filter(Boolean);
    const activePlayers = players.filter((p) => p.tasks[task.id] === "active");
    const planner = players.find(p => p.id === activePlayer);
    const objectiveChecks = (o: Objective) => activePlayers.map((p) => (
        <label key={p.id} className="obj-check" style={{ color: p.color }}>
            <input type="checkbox" checked={!!p.objectivesDone[o.id]} onChange={() => toggleObjective(p.id, o.id)} />
            {p.name}
        </label>
    ));
    const focusObjective = (o: Objective) => {
        const points = objectivePoints(o, mapKey);
        if (!points.length) return null;
        return <button className="link" onClick={() => onFocus(points[0].position)}>{ui("на карте")}{points.length > 1 ? ` (${points.length})` : ""}</button>;
    };
    const routeChip = (o: Objective) => {
        const label = stopLabels.get(o.id);
        if (!label) return null;
        return (
            <button className="stop-chip" style={{ "--rc": label.color } as React.CSSProperties} title={ui("Показать точку маршрута на карте")} onClick={() => onPickStop(o.id)}>
                {label.label}
            </button>
        );
    };
    return (
        <article className={"card" + (open ? " open" : "") + (picked ? "" : " unpicked")}>
            <div className="card-head" onClick={onToggle}>
                <input
                    type="checkbox"
                    className="pick"
                    checked={picked}
                    title={picked ? ui("В плане: квест на карте, в рейдах и путях — нажми, чтобы убрать") : ui("Не в плане — нажми, чтобы показывать на карте, в рейдах и путях")}
                    onClick={(e) => e.stopPropagation()}
                    onChange={onTogglePick}
                />
                {trader?.image && <img className="trader" src={trader.image} alt="" referrerPolicy="no-referrer" />}
                <div className="card-title">
                    <div className="name">{task.name}</div>
                    <div className="meta">
                        {trader?.name ?? (task.chapter ? ui("Сюжет") : "")} · {unlockText(task, bundle)}
                        {mapName && ` · ${mapName}`}
                        {task.chapter && <span className="badge story">{ui("Сюжет")}</span>}
                        {(task.faction === "USEC" || task.faction === "BEAR") && <span className="badge">{task.faction}</span>}
                        {task.kappa && <span className="badge">{ui("Каппа")}</span>}
                        {task.lightkeeper && <span className="badge lk">{ui("Смотритель")}</span>}
                    </div>
                    {labels.length > 0 && (
                        <div className="stop-chips" title={ui("Точки маршрута на карте")}>
                            {labels.map((l) => (
                                <span key={l.label} className="stop-chip" style={{ "--rc": l.color } as React.CSSProperties}>
                                    {l.label}
                                </span>
                            ))}
                        </div>
                    )}
                </div>
                <div className="who" onClick={(e) => e.stopPropagation()}>
                    {players.map((p, i) => {
                        const s = (p.tasks[task.id] as TaskStatus | undefined) ?? "none";
                        const avail = s === "none" && isAvailable(task, p);
                        return (
                            <button
                                key={p.id}
                                className={`pdot ${s}${avail ? " avail" : ""}`}
                                style={{ "--c": p.color } as React.CSSProperties}
                                title={ui`${p.name}: ${ui(STATUS_TITLE[s])}${avail ? ui(" (можно взять)") : ""} — нажми, чтобы сменить`}
                                onClick={() => setTaskStatus(p.id, task.id, NEXT[s])}
                            >
                                {s === "done" ? "✓" : s === "active" ? "▶" : i + 1}
                            </button>
                        );
                    })}
                </div>
            </div>
            {open && (
                <div className="card-body">
                    {task.image && <img className="task-image" src={task.image} alt="" loading="lazy" referrerPolicy="no-referrer" />}
                    {prereq.length > 0 && <div className="hint">{ui("Открывается после:")} {prereq.join(", ")}</div>}
                    {task.conditions?.delay && <div className="hint">{task.conditions.delay[0] === 36000
                        ? ui("Задание станет доступно через 10 ч после выполнения условий.")
                        : ui("Задание станет доступно через 30–35 мин после выполнения условий.")}</div>}
                    {task.conditions?.warning && <div className="hint">{ui(task.conditions.warning)}</div>}
                    {!!conflicts?.length && <div className="hint">{ui("Задание провалится, если завершить одно из следующих заданий")}: {conflicts.join(", ")}</div>}
                    {task.noData && (
                        <div className="hint">
                            {ui("Во встроенном справочнике пока нет описания целей этого квеста.")}
                        </div>
                    )}
                    {task.chapter && !hasPoints && (
                        <div className="hint">
                            {ui("У шагов главы нет координат: они не попадают на карту и в маршрут — только в подсказки «Попутно в любом рейде» на картах этой главы.")}
                        </div>
                    )}
                    {keys.length > 0 && (
                        <div className="task-items">
                            <span className="muted">{ui("Ключи:")}</span>
                            {keys.map((k) => (
                                <span key={k.keys.join("|")} className="key-chip" title={k.given ? ui("Выдают при взятии квеста — не забудь взять в рейд") : undefined}>
                                    🔑 {k.keys.map((id) => <ItemIcon key={id} bundle={bundle} id={id} size={24} />)}
                                    {k.given && <small>{ui("выдают")}</small>}
                                </span>
                            ))}
                        </div>
                    )}
                    {startItems.length > 0 && (
                        <div className="task-items">
                            <span className="muted">{ui("Выдают при взятии:")}</span>
                            {startItems.map((s) => (
                                <span key={s.item} className="start-item">
                                    <ItemIcon bundle={bundle} id={s.item} size={28} />
                                    {s.count > 1 && <small>×{s.count}</small>}
                                </span>
                            ))}
                        </div>
                    )}
                    {task.chapter ? (
                        <StorySteps
                            bundle={bundle}
                            task={task} players={activePlayers} raid={raid} onTrack={onTrack}
                            objectives={task.objectives}
                            renderActions={(o) => {
                                const planMaps = planner && planner.tasks[task.id] !== "done" && !planner.objectivesDone[o.id]
                                    ? bundle.maps.filter(m => objectivePoints(o, m.key).length > 0)
                                    : [];
                                return <>{routeChip(o)}
                                    {o.zones?.map((z,i) => <button className="link" key={i}
                                        onClick={() => onStoryMap(z.map,z.position,o.id+"/"+z.map+"/"+i)}>
                                        ◇ {bundle.maps.find(m => m.key === z.map)?.name} {i+1}{z.approx ? " ≈" : ""}
                                    </button>)}
                                    {!o.zones?.length && focusObjective(o)}
                                    {planMaps.map(m => (
                                        <button className="link" key={m.key} onClick={() => onPlanStoryStep(task, o.id, m.key)}>
                                            {ui("В план рейда ·")} {m.name}
                                        </button>
                                    ))}
                                    {objectiveChecks(o)}</>;
                            }}
                        />
                    ) : <ul className="objectives">
                        {task.objectives.map((o) => {
                            const route = routeChip(o);
                            return (
                                <li key={o.id} className={o.optional ? "optional" : ""}>
                                    <div className="obj-line">
                                        {route}
                                        <span className="obj-type">{ui(OBJECTIVE_LABEL[o.type] ?? o.type)}</span>
                                        <span className="obj-text">
                                            {o.text}
                                            {o.count && o.count > 1 ? ` ×${o.count}` : ""}
                                            {o.fir && <span className="badge fir">FIR</span>}
                                            {o.optional && <span className="badge">{ui("необяз.")}</span>}
                                        </span>
                                    </div>
                                    <div className="obj-extra">
                                        {(o.items?.slice(0, 6) ?? []).map((id) => <ItemIcon key={id} bundle={bundle} id={id} size={28} />)}
                                        {o.items && o.items.length > 6 && <span className="muted">+{o.items.length - 6}</span>}
                                        {o.markerItem && <ItemIcon bundle={bundle} id={o.markerItem} size={28} />}
                                        {o.questItem && <ItemIcon bundle={bundle} id={o.questItem} size={28} />}
                                        {o.keys?.map((alt) => alt.map((k) => <span key={k} className="key-chip">🔑 <ItemIcon bundle={bundle} id={k} size={24} /></span>))}
                                        {!route && focusObjective(o)}
                                        {objectiveChecks(o)}
                                    </div>
                                </li>
                            );
                        })}
                    </ul>}
                    {task.wiki && (
                        <a href={task.wiki} target="_blank" rel="noreferrer" className="link">
                            {ui("Вики ↗")}
                        </a>
                    )}
                </div>
            )}
        </article>
    );
}
