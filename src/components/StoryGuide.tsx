import { useSticky } from "../lib/sticky";
import type { Objective } from "../types";

export function EndingGuide({ player }: {player: string}) {
    const [path, setPath] = useSticky<string>("story.path."+player, "");
    const names: Record<string,string> = {n:"Выживший", yn:"Падший", yyn:"Должник", yyy:"Спаситель"};
    const questions = ["Принять предложение Кермана?", "Согласиться искать улики против TerraGroup?", "Передать восемь из девяти основных улик?"];
    return <details className="branch-guide">
        <summary>Билет · прогноз концовки со спойлерами</summary>
        <p>Выбор в игре может закрыть другие ветки. Здесь можно проверить последствия, не меняя прогресс.</p>
        {questions.map((q,i) => path.startsWith("y".repeat(i)) && <div className="row" key={q}>
            <span>{q}</span>
            {["y","n"].map(v => <button key={v} aria-pressed={path[i]===v} onClick={() => setPath(path.slice(0,i)+v)}>{v==="y"?"Да":"Нет"}</button>)}
        </div>)}
        {names[path] && <strong>Ветка «{names[path]}»</strong>}
        {path && <button className="link" onClick={() => setPath("")}>Сбросить прогноз</button>}
    </details>;
}

export function RaidCounter({ objective, raid, player }: {objective:Objective;raid?:number;player:string}) {
    const [progress, update] = useSticky<{raid?:number; count:number}>("story.counter."+player+"."+objective.id,{count:0});
    const count = progress.raid === raid ? progress.count : 0;
    const setCount = (n:number) => update({raid,count:n});
    const goal = objective.storyStep?.oneRaid;
    if (!goal) return null;
    return <div className="row">За один рейд · {count}/{goal}
        <button disabled={count>=goal} onClick={()=>setCount(count+1)}>+1</button>
        <button onClick={()=>setCount(0)}>Сброс</button>
        <small>{raid ? "текущий рейд" : "ручной счёт"}</small>
    </div>;
}
