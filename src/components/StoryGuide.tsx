import { ui } from "../lib/i18n";
import { useSticky } from "../lib/sticky";
import type { Objective } from "../types";

export function EndingGuide({ player }: {player: string}) {
    const [path, setPath] = useSticky<string>("story.path."+player, "");
    const names: Record<string,string> = {n:ui("Выживший"), yn:ui("Падший"), yyn:ui("Должник"), yyy:ui("Спаситель")};
    const questions = [ui("Принять предложение Кермана?"), ui("Согласиться искать улики против TerraGroup?"), ui("Передать восемь из девяти основных улик?")];
    return <details className="branch-guide">
        <summary>{ui("Билет · прогноз концовки со спойлерами")}</summary>
        <p>{ui("Выбор в игре может закрыть другие ветки. Здесь можно проверить последствия, не меняя прогресс.")}</p>
        {questions.map((q,i) => path.startsWith("y".repeat(i)) && <div className="row" key={q}>
            <span>{q}</span>
            {["y","n"].map(v => <button key={v} aria-pressed={path[i]===v} onClick={() => setPath(path.slice(0,i)+v)}>{v==="y"?ui("Да"):ui("Нет")}</button>)}
        </div>)}
        {names[path] && <strong>{ui("Ветка «")}{names[path]}»</strong>}
        {path && <button className="link" onClick={() => setPath("")}>{ui("Сбросить прогноз")}</button>}
    </details>;
}

export function RaidCounter({ objective, raid, player }: {objective:Objective;raid?:number;player:string}) {
    const [progress, update] = useSticky<{raid?:number; count:number}>("story.counter."+player+"."+objective.id,{count:0});
    const count = progress.raid === raid ? progress.count : 0;
    const setCount = (n:number) => update({raid,count:n});
    const goal = objective.storyStep?.oneRaid;
    if (!goal) return null;
    return <div className="row">{ui("За один рейд ·")} {count}/{goal}
        <button disabled={count>=goal} onClick={()=>setCount(count+1)}>+1</button>
        <button onClick={()=>setCount(0)}>{ui("Сброс")}</button>
        <small>{raid ? ui("текущий рейд") : ui("ручной счёт")}</small>
    </div>;
}
