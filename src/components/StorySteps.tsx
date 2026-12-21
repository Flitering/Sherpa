import { ui } from "../lib/i18n";
import { useState, type ReactNode } from "react";
import { currentStep } from "../lib/campaign";
import { RaidCounter } from "./StoryGuide";
import type { Bundle, Objective, Task, Player } from "../types";
import { OBJECTIVE_LABEL } from "../lib/quests";
import ItemIcon from "./ItemIcon";

interface Props {
    task: Task;
    players: Player[];
    raid?: number;
    onTrack: (player:string,task:string,id:string) => void;
    objectives: Objective[];
    bundle: Bundle;
    renderActions: (objective: Objective) => ReactNode;
}

interface Entry {
    objective: Objective;
    number: number;
}

const quantity = new Intl.NumberFormat("ru");
const idPattern = /^(?:[0-9a-f]{24}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i;

export default function StorySteps({ objectives, bundle, renderActions,task,players,onTrack,raid }: Props) {
    const [all,setAll] = useState(false);
    const current = players.map(p=>currentStep(task,p)?.id);
    const reveal = all;
    const [map, setMap] = useState("");
    const [includeOptional, setIncludeOptional] = useState(true);
    if (!objectives.length) return null;

    const mapNames = new Map(bundle.maps.map((entry) => [entry.key, entry.name]));
    const mapKeys = new Set(objectives.flatMap((objective) => objective.maps));
    const hasOptional = objectives.some((objective) => objective.optional);
    const groups: { alternative?: string; steps: Entry[] }[] = [];
    for (const [index, objective] of objectives.entries()) {
        if (!reveal && (players.length ? !current.includes(objective.id) : index !== 0)) continue;
        const step = { objective, number: index + 1 };
        const alternative = objective.storyStep?.alternative;
        const previous = groups.at(-1);
        if (alternative && previous?.alternative === alternative) previous.steps.push(step);
        else groups.push({ alternative, steps: [step] });
    }
    const visible = groups.map(({ alternative, steps }) => ({
        alternative,
        steps: steps.filter(({ objective }) => (includeOptional || !objective.optional) && (!map || objective.maps.includes(map))),
    })).filter(({ steps }) => steps.length > 0);
    const visibleCount = visible.reduce((count, group) => count + group.steps.length, 0);

    function renderStep({ objective, number }: Entry) {
        const data = objective.storyStep;
        const action = data?.action ?? objective.type;
        const label = action === "choice" ? ui("Выбрать") : action === "wait" ? ui("Дождаться") : OBJECTIVE_LABEL[action];
        const locations = objective.maps.flatMap((key) => mapNames.get(key) ?? []);
        const items = data?.items?.length ? data.items :
            (objective.items ?? (objective.questItem ? [objective.questItem] : []))
                .map((item) => ({ item, amount: objective.count, fir: objective.fir }));
        const actions = renderActions(objective);
        return (
            <li key={objective.id} className={"story-step" + (objective.optional ? " optional" : "")} value={number}>
                <div className="story-step-labels">
                    <span className="obj-type">{label ?? ui("Цель")}</span>
                    {objective.optional && <span className="badge">{ui("Необязательно")}</span>}
                    {data?.conditional && <span className="badge">{ui("По условию")}</span>}
                </div>
                {data?.section && <div className="muted">{data.section}</div>}
                {data?.warning && <div className="story-warning">⚠ {data.warning}</div>}
                {objective.zones?.some(z => z.landmark) &&
                    <small className="muted">{ui("Маршрут до точки подхода. Кружок показывает саму цель.")}</small>}
                {objective.zones?.some(z => z.map === "icebreaker" && z.position.y >= 40.7) &&
                    <small className="story-warning">{ui("Выйдите с палубы офицеров наружу и поднимитесь по трапам на крышу. Отогрейте люк горелкой BBQ-S43 и спрыгните в рубку. Обратно выходите через боковую дверь.")}</small>}
                {objective.id === "wiki-the-ticket-1p6hd1r" &&
                    <small className="muted">{ui("Проверьте щиты и найдите неисправный. Возьмите набор инструментов.")}</small>}
                {data?.draft && <small className="muted">{ui("Справочный шаг · проверить в игре")}</small>}
                {data?.needs && <div>{ui("Понадобится ·")} {data.needs}</div>}
                {players.map((p,i) => <div className="row" key={p.id}>
                    {current[i] === objective.id ? <strong>{ui("◆ Сейчас ·")} {p.name}</strong> :
                        !p.objectivesDone[objective.id] && <button onClick={()=>onTrack(p.id,task.id,objective.id)}>{ui("Отслеживать ·")} {p.name}</button>}
                    {current[i] === objective.id && data?.oneRaid && <RaidCounter key={p.id+objective.id} player={p.id} raid={raid} objective={objective}/>}
                </div>)}
                <div className="story-step-text">{objective.text}{objective.count && objective.count > 1 ? ` ×${objective.count}` : ""}</div>
                {locations.length > 0 && (
                    <div className="story-step-detail"><span className="muted">{ui("Карты:")}</span> {locations.join(" · ")}</div>
                )}
                {(items.length > 0 || actions) && (
                    <div className="obj-extra">
                        {items.slice(0, 6).map((entry, index) => (
                            <span key={`${entry.item}-${index}`} className="start-item" title={bundle.items[entry.item] ? undefined : entry.item}>
                                {bundle.items[entry.item] ? (
                                    <ItemIcon bundle={bundle} id={entry.item} size={28} />
                                ) : (
                                    <span className="muted">{idPattern.test(entry.item) ? ui("См. описание шага") : entry.item}</span>
                                )}
                                {entry.amount !== undefined && entry.amount > 1 && <small>×{quantity.format(entry.amount)}</small>}
                                {entry.fir && <span className="badge fir" title={ui("Найти в рейде")}>FIR</span>}
                            </span>
                        ))}
                        {items.length > 6 && <span className="muted">+{items.length - 6}</span>}
                        {actions}
                    </div>
                )}
                {!!data?.choices?.length && (
                    <ul className="story-step-choices">
                        {data.choices.map((choice) => <li key={choice.id}>{choice.text}</li>)}
                    </ul>
                )}
            </li>
        );
    }

    return (
        <section className="story-steps" aria-label={ui("Шаги главы")}>
            <div className="panel-title"><span>{ui("Шаги главы")}</span><small>{visibleCount} {ui("из")} {objectives.length}</small></div>
            <div className="row story-step-filters">
                {<button onClick={()=>{setAll(!all);setMap("");setIncludeOptional(true);}}>
                    {all ? ui("Только текущий шаг") : ui("Все шаги · спойлеры")}</button>}
                {reveal && mapKeys.size > 0 && (
                    <label className="field">
                        {ui("Карта шага")}
                        <select value={map} onChange={(e) => setMap(e.target.value)}>
                            <option value="">{ui("Все карты")}</option>
                            {bundle.maps.filter((entry) => mapKeys.has(entry.key)).map((entry) => (
                                <option key={entry.key} value={entry.key}>{entry.name}</option>
                            ))}
                        </select>
                    </label>
                )}
                {reveal && hasOptional && (
                    <label className="check"><input type="checkbox" checked={includeOptional} onChange={(e) => setIncludeOptional(e.target.checked)} /> {ui("Показывать необязательные")}</label>
                )}
            </div>
            {visibleCount === 0 && <p className="empty">{ui("Нет текущего шага. Откройте все шаги для выбора ветки.")}</p>}
            <ol className="story-step-list">
                {visible.map(({ alternative, steps }) => alternative ? (
                    <li key={steps[0].objective.id} className="story-step-alternatives">
                        <span className="muted">{ui("Варианты выполнения")}</span>
                        <ol className="story-step-list">{steps.map(renderStep)}</ol>
                    </li>
                ) : renderStep(steps[0]))}
            </ol>
        </section>
    );
}
