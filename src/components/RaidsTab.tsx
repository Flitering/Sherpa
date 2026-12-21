import { ui, pointName } from "../lib/i18n";
import { exitNote, ordinary } from "../lib/exits";
import { useSticky } from "../lib/sticky";
import type { Bundle, GameMap, Player, Task } from "../types";
import type { RaidPlan, RaidSettings } from "../lib/raids";
import { DEFAULT_RAID_SETTINGS, fmtMin } from "../lib/raids";
import { OBJECTIVE_LABEL } from "../lib/quests";
import ItemIcon from "./ItemIcon";
import { describeRoute, type DetailRoute } from "../lib/navdetail";

interface Props {
    bundle: Bundle;
    map: GameMap;
    plan: RaidPlan;
    players: Player[];
    settings: RaidSettings;
    setSettings: (s: RaidSettings) => void;
    selected: number | null;
    setSelected: (i: number | null) => void;
    extractOverride: Record<number, string>;
    setExtractOverride: (o: Record<number, string>) => void;
    includeShoot: boolean;
    setIncludeShoot: (b: boolean) => void;
    sideTasks: { task: Task; text: string; players: Player[] }[];
    onStart: (raid: number) => void;
    onFocusStop: (stopId: string, raid: number) => void;
    sessionRaid?: string;
    routesState: "none" | "loading" | "computing" | "real" | "error" | "straight";
    routeMode: "real" | "straight";
    setRouteMode: (m: "real" | "straight") => void;
    onEscape: (exit: GameMap["extracts"][number])=>void;
    activeRaid: boolean;
    manual: boolean;
    availableExtracts?: string[];
    /** Список выходов прочитан со скриншота в текущем рейде. */
    exitsFromShot?: boolean;
    setAvailableExtracts: (list: string[] | undefined) => void;
    detail?: { stopId: string; route: DetailRoute | null; loading: boolean };
}

const ROUTES_TEXT = {
    none: "пути по прямой (у этой карты нет схемы для расчёта)",
    loading: "строю сетку проходимости…",
    computing: "считаю пути по карте…",
    real: "пути по карте: в обход зданий, заборов и минных полей",
    error: "не удалось построить сетку — пути по прямой",
    straight: "пути по прямой (выбрано): линии идут сквозь стены и препятствия",
};

export default function RaidsTab(p: Props) {
    const [tune, setTune] = useSticky("raids.tune", false);
    const [exitsOpen, setExitsOpen] = useSticky("raids.exitsOpen", false);
    const exits = p.map.extracts.filter((e) => e.faction !== "scav");
    const avail = p.availableExtracts ? new Set(p.availableExtracts) : undefined;
    const isOn = (name: string) => !avail || avail.has(name);
    const toggleExit = (name: string) => {
        const cur = new Set(avail ?? exits.map((e) => e.name));
        if (cur.has(name)) cur.delete(name);
        else cur.add(name);
        p.setAvailableExtracts([...cur]);
    };
    const s = p.settings;
    const set = (patch: Partial<RaidSettings>) => p.setSettings({ ...s, ...patch });
    const total = p.plan.raids.reduce((a, r) => a + r.steps.length, 0);

    return (
        <div className="tab">
            <div className="panel-title">
                <span>{ui("План ·")} {p.map.name}</span>
                <small>
                    {p.plan.raids.length} {ui("рейд(а) ·")} {total} {ui("точек · рейд")} {fmtMin(p.plan.raidSec)}
                </small>
            </div>

            <div className="row">
                <div className="seg">
                    <button className={p.routeMode === "real" ? "on" : ""} onClick={() => p.setRouteMode("real")} title={ui("Маршрут по улицам и проходам, в обход препятствий")}>
                        {ui("Пути по карте")}
                    </button>
                    <button className={p.routeMode === "straight" ? "on" : ""} onClick={() => p.setRouteMode("straight")} title={ui("Прямые линии между точками, сквозь стены")}>
                        {ui("По прямой")}
                    </button>
                </div>
            </div>
            <div className={"routes-state " + p.routesState}>{p.routesState === "real" && !p.map.display.svgPath
                ? p.plan.raids.some(r => r.approximate?.some(Boolean))
                    ? ui("Часть проходов не найдена. Для этих участков показано только примерное время.")
                    : ui("Путь по схеме этажа. У лестницы указан следующий этаж.")
                : ui(ROUTES_TEXT[p.routesState])}</div>

            <div className="exits squad-box">
                <button className="exits-head" onClick={()=>setExitsOpen(!exitsOpen)} aria-expanded={exitsOpen}>
                    <span>{exitsOpen?"▾":"▸"} {ui("Выходы ·")} {avail?.size ?? 0} {ui("из")} {exits.length}</span>
                    <small>{p.manual?ui("вручную"):p.exitsFromShot?ui("скриншот"):p.activeRaid?ui("в рейде"):ui("до рейда")}</small>
                </button>
                {!avail?.size && <p className="story-warning">{ui("Выход не выбран.")} {exits.length?ui("Проверьте условия и отметьте доступный выход."):ui("Для этой карты нет обычных выходов ЧВК.")}</p>}
                <p className="hint">{p.activeRaid?ui("Дважды нажмите O и сделайте скриншот. Вручную отмечайте только проверенные выходы."):ui("Автоматически учитываются обычные выходы. После спавна список нужно подтвердить заново.")}</p>
                {exitsOpen && <>
                    <p className="hint">{ui("Галочка разрешает вести к выходу. «К выходу» запускает отдельный маршрут без квестов.")}</p>
                    {p.manual && <button onClick={()=>p.setAvailableExtracts(undefined)}>{ui("Вернуть автовыбор")}</button>}
                    {exits.map(e=><div className="exit-item" key={e.name}><label className="exit-option">
                        <input type="checkbox" checked={isOn(e.name)} onChange={()=>toggleExit(e.name)}/>
                        <span>{pointName(e)}<small className={ordinary(p.map,e)?"muted":"exit-condition"}>{exitNote(p.map,e,p.bundle.items)}</small></span>
                    </label>
                    {!p.sessionRaid && isOn(e.name) && <button onClick={()=>p.onEscape(e)} title={ui("Только эвакуация без квестов")}>{ui("К выходу")}</button>}
                    </div>)}
                </>}
            </div>
            <div className="row">
                <button className={p.selected === null ? "on" : ""} onClick={() => p.setSelected(null)}>{ui("Все рейды")}</button>
                <button onClick={() => setTune(!tune)}>{tune ? ui("Скрыть настройки") : ui("⚙ Темп")}</button>
                <label className="check">
                    <input type="checkbox" checked={p.includeShoot} onChange={(e) => p.setIncludeShoot(e.target.checked)} /> {ui("зоны убийств")}
                </label>
            </div>

            {tune && (
                <div className="tune">
                    <label>
                        {ui("Скорость")} <b>{s.speed.toFixed(1)} {ui("м/с")}</b>
                        <input type="range" min={1.2} max={4} step={0.1} value={s.speed} onChange={(e) => set({ speed: +e.target.value })} />
                        <small>{ui("осторожно ≈1.8 · бодро ≈2.5 · спринт ≈4")}</small>
                    </label>
                    <label title={ui("Используется, только если пути по карте недоступны")}>
                        {ui("Обходы зданий (без сетки)")} <b>×{s.detour.toFixed(2)}</b>
                        <input type="range" min={1} max={2} step={0.05} value={s.detour} onChange={(e) => set({ detour: +e.target.value })} />
                    </label>
                    <label>
                        {ui("Планировать")} <b>{Math.round(s.budgetShare * 100)}%</b> {ui("времени рейда")}
                        <input type="range" min={0.3} max={0.95} step={0.05} value={s.budgetShare} onChange={(e) => set({ budgetShare: +e.target.value })} />
                        <small>{ui("остальное — бой, лут, ожидание")}</small>
                    </label>
                    <button onClick={() => p.setSettings(DEFAULT_RAID_SETTINGS)}>{ui("По умолчанию")}</button>
                </div>
            )}

            {p.plan.raids.length === 0 && <p className="empty">{ui("На этой карте нет целей у активных квестов. Отметь квесты на вкладке «Квесты».")}</p>}

            {p.plan.raids.map((r) => {
                const open = p.selected === r.index;
                const over = r.totalSec > p.plan.budgetSec;
                const players = [...new Map(r.steps.flatMap((st) => st.stop.players).map((pl) => [pl.id, pl])).values()];
                const keys = [...new Set(r.steps.flatMap((st) => st.stop.objective.keys?.map((alt) => alt[0]) ?? []))];
                return (
                    <article key={r.index} className={"raid" + (open ? " open" : "")} style={{ "--rc": r.color } as React.CSSProperties}>
                        <header onClick={() => p.setSelected(open ? null : r.index)}>
                            <span className="raid-no">{r.index + 1}</span>
                            <div className="raid-title">
                                <div className="name">
                                    {r.name}
                                    {r.best && <span className="badge best" title={ui("Больше всего целей в минуту при выбранных выходах")}>{ui("★ выгоднее всего")}</span>}
                                </div>
                                <div className="meta">
                                    {r.steps.length} {ui("точек")}{r.shared ? ui` · общих ${r.shared}` : ""} ·{" "}
                                    <span className={over ? "warn" : ""}>~{fmtMin(r.totalSec)}</span>
                                    {r.lengthM !== undefined && ui` · ${(r.lengthM / 1000).toFixed(1)} км`}
                                    {r.extract ? ui` · выход: ${pointName(r.extract)}` : ui(" · без выхода")}
                                </div>
                            </div>
                            <div className="raid-who">
                                {players.map((pl) => (
                                    <i key={pl.id} style={{ background: pl.color }} title={pl.name} />
                                ))}
                            </div>
                        </header>
                        <div className="raid-bar">
                            <div style={{ width: `${Math.min(100, (r.travelSec / p.plan.raidSec) * 100)}%` }} className="bar-travel" title={ui("дорога")} />
                            <div style={{ width: `${Math.min(100, (r.taskSec / p.plan.raidSec) * 100)}%` }} className="bar-task" title={ui("задания")} />
                        </div>
                        {open && (
                            <div className="raid-body">
                                <ol className="steps">
                                    {r.steps.map((st, i) => (
                                        <li key={st.stop.id} className={p.detail?.stopId === st.stop.id ? "selected" : ""} onClick={() => p.onFocusStop(st.stop.id, r.index)}>
                                            <span className="num">
                                                {r.index + 1}.{i + 1}
                                            </span>
                                            <div>
                                                <div className="name">
                                                    {st.stop.task.name} <small className="muted">· {fmtMin(st.eta)}</small>
                                                </div>
                                                <div className="desc">
                                                    <b>{ui(OBJECTIVE_LABEL[st.stop.objective.type] ?? "")}</b> {st.stop.objective.text}
                                                </div>
                                                <div className="who-line">
                                                    {st.stop.players.map((pl) => (
                                                        <span key={pl.id} style={{ color: pl.color }}>● {pl.name} </span>
                                                    ))}
                                                    {st.stop.points.length > 1 && <span className="muted">{ui("· мест:")} {st.stop.points.length}</span>}
                                                </div>
                                                {p.detail?.stopId === st.stop.id && (
                                                    <div className="detail-steps">
                                                        {p.detail.loading
                                                            ? ui("строю путь через двери и лестницы…")
                                                            : p.detail.route
                                                              ? describeRoute(p.detail.route).map((t, k) => <span key={k}>{t}</span>)
                                                              : ui("подробный путь не найден — показан общий")}
                                                    </div>
                                                )}
                                            </div>
                                        </li>
                                    ))}
                                </ol>
                                {keys.length > 0 && (
                                    <div className="raid-keys">
                                        <span className="muted">{ui("Ключи:")}</span>
                                        {keys.map((k) => <ItemIcon key={k} bundle={p.bundle} id={k} size={30} />)}
                                    </div>
                                )}
                                <label className="field">
                                    {ui("Выход")}
                                    <select
                                        value={p.extractOverride[r.index] ?? ""}
                                        onChange={(e) => {
                                            const o = { ...p.extractOverride };
                                            if (e.target.value) o[r.index] = e.target.value;
                                            else delete o[r.index];
                                            p.setExtractOverride(o);
                                        }}
                                    >
                                        <option value="">{ui("Авто")}{r.extract && !p.extractOverride[r.index] ? ` (${pointName(r.extract)})` : ""}</option>
                                        {exits.filter(e=>isOn(e.name)).map((e) => (
                                            <option key={e.name} value={e.name}>{pointName(e)}{e.faction === "shared" ? ui(" (общий)") : ""}</option>
                                        ))}
                                        {p.map.transits.map((t) => (
                                            <option key={t.name} value={t.name}>{ui("Переход ·")} {pointName(t)}</option>
                                        ))}
                                    </select>
                                </label>
                                <button className="primary wide" onClick={() => p.onStart(r.index)}>
                                    {p.sessionRaid === r.name ? ui("▶ Навигатор запущен") : ui("▶ В рейд — запустить навигатор")}
                                </button>
                            </div>
                        )}
                    </article>
                );
            })}

            {p.sideTasks.length > 0 && (
                <section className="side-tasks">
                    <div className="panel-title"><span>{ui("Попутно в любом рейде")}</span></div>
                    {p.sideTasks.map((t, i) => (
                        <div key={i} className="side-task">
                            <b>{t.task.name}</b> — {t.text}{" "}
                            {t.players.map((pl) => <span key={pl.id} style={{ color: pl.color }}>●</span>)}
                        </div>
                    ))}
                </section>
            )}

            <p className="hint">
                {ui("Время — оценка: путь по прямой × коэффициент обходов, плюс время на каждую цель и дорогу до выхода. Рейды упорядочены: сначала с общими целями.")}
            </p>
        </div>
    );
}
