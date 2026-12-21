import { ui } from "../lib/i18n";
import {useState} from "react";
import {currentStep} from "../lib/campaign";
import {newPlayer, type AppState} from "../lib/store";
import type {Bundle} from "../types";
import {overlaps,readFriend,sharePlayer} from "../lib/squad";

export default function SquadShare({state,setState,bundle}:{state:AppState;setState:(s:AppState)=>void;bundle:Bundle}) {
    const [pending,preview] = useState<ReturnType<typeof readFriend>>();
    const [message,notify] = useState("");
    const me = state.players.find(p=>p.id===state.activePlayer)!;
    const existing = state.players.find(p=>p.id===pending?.id);
    const common = overlaps(bundle.tasks,state.players,me.id,(t,p)=>currentStep(t,p)?.id);
    function download(){
        const url=URL.createObjectURL(new Blob([JSON.stringify(sharePlayer(state.mode,me))],{type:"application/json"}));
        const link=document.createElement("a");
        link.href=url;
        link.download="sherpa-quests-"+state.mode+"-"+me.id+".json";
        link.click();
        setTimeout(()=>URL.revokeObjectURL(url),1000);
    }
    function apply(){
        if (!pending || pending.id===me.id) return;
        if (existing && !existing.sharedAt) {
            notify(ui("Совпадение с локальным профилем. Импорт отменён."));
            preview(undefined);
            return;
        }
        const player={...(existing ?? newPlayer(pending.name,state.players.length)),...pending};
        setState({...state,players:existing ? state.players.map(p=>p.id===player.id?player:p) : [...state.players,player]});
        preview(undefined);
        notify(ui("Прогресс загружен · ")+player.name);
    }
    return <section className="squad-box">
        <div className="panel-title">{ui("Обмен квестами")} <small>{state.mode==="regular"?"PvP":"PvE"}</small></div>
        <p className="hint">{ui("Отправьте другу JSON профиля «")}{me.name}{ui("». В нём только ID, имя, уровень и прогресс квестов. Загружайте свежий файл после рейда.")}</p>
        <div className="row">
            <button onClick={download}>{ui("Скачать мой JSON")}</button>
            <label className="button">{ui("Импорт друга")}
                <input type="file" hidden accept=".json" onChange={async e=>{
                    const file=e.target.files?.[0];
                    e.target.value="";
                    if(!file)return;
                    preview(undefined);notify("");
                    try {
                        if(file.size>2000000)throw Error(ui("Файл больше 2 МБ"));
                        preview(readFriend(await file.text(),state.mode,bundle.tasks,me.id));
                    }catch(err){notify(err instanceof SyntaxError?ui("Не удалось прочитать JSON"):(err as Error).message)}
                }}/>
            </label>
        </div>
        {message && <p role="status">{message}</p>}
        {pending && <div className="friend-preview">
            <strong>{pending.name} {ui("· ур.")} {pending.level}</strong> · {Object.values(pending.tasks).filter(s=>s==="active").length} {ui("активных")}
            <p>{new Date(pending.sharedAt).toLocaleString(document.documentElement.lang)}</p>
            {existing && <p>{ui("Заменится только прогресс «")}{existing.name}{ui("», включая местные отметки.")}</p>}
            {existing?.sharedAt && existing.sharedAt>pending.sharedAt && <p className="story-warning">{ui("Файл старее предыдущей загрузки.")}</p>}
            <div className="row"><button onClick={apply}>{existing?ui("Обновить друга"):ui("Добавить в группу")}</button>
            <button onClick={()=>preview(undefined)}>{ui("Отмена")}</button></div>
        </div>}
        <div className="panel-title">{ui("Общие квесты ·")} {common.length}</div>
        {!common.length && <p className="hint">{ui("Здесь появятся задания, которые активны у вас и хотя бы у одного друга.")}</p>}
        {common.map(({task,friends,common:steps})=><details key={task.id}>
            <summary>{task.name} · {friends.map(p=>p.name).join(", ")}</summary>
            {steps.map(o=><p key={o.id}>{o.text} <small>{friends.filter(p=>!p.objectivesDone[o.id] && (!task.chapter || currentStep(task,p)?.id===o.id)).map(p=>p.name).join(", ")}</small></p>)}
            {!steps.length && <p>{ui("Нет общих незавершённых целей. Для сюжета выберите отслеживаемый шаг.")}</p>}
        </details>)}
    </section>
}
