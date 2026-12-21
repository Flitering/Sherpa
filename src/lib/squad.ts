import { ui } from "./i18n.ts";
import type { GameMode, Player, Task } from "../types";

export function sharePlayer(mode: GameMode, p: Player) {
    const {id,name,level,tasks,objectivesDone,storyFocus} = p;
    return {format:"sherpa-player-v1", mode, saved: new Date().toISOString(),
        player:{id,name,level,tasks,objectivesDone,storyFocus:storyFocus ?? {}}};
}

function entries(value: unknown) {
    if (!value || typeof value !== "object" || Array.isArray(value)) throw Error(ui("Неверный формат прогресса"));
    return Object.entries(value);
}

export function readFriend(text: string, mode: GameMode, catalog: Task[], me: string) {
    const data = JSON.parse(text.replace(/^\uFEFF/,""));
    if (data?.format !== "sherpa-player-v1") throw Error(ui("Нужен файл одного игрока из раздела «Обмен квестами»"));
    if (data.mode !== mode) throw Error(ui("Файл из другого режима. Проверьте PvP и PvE."));
    const p = data.player;
    if (!p || typeof p.id !== "string" || !/^[a-zA-Z0-9_-]{1,32}$/.test(p.id) ||
        typeof p.name !== "string" || !p.name.trim() || p.name.length > 40 ||
        !Number.isInteger(p.level) || p.level < 1 || p.level > 79 ||
        typeof data.saved !== "string" || !Number.isFinite(Date.parse(data.saved))) throw Error(ui("Повреждены данные игрока"));
    const id = "friend-"+p.id;
    if (p.id === me || id === me) throw Error(ui("Это ваш профиль. Выберите файл друга."));
    const tasks = new Map(catalog.map(t=>[t.id,t]));
    const ids = new Set(catalog.flatMap(t=>t.objectives.map(o=>o.id)));
    const valid = entries(p.tasks).every(([k,v])=>tasks.has(k) && (v==="done" || v==="active")) &&
        entries(p.objectivesDone).every(([k,v])=>ids.has(k) && v===true) &&
        entries(p.storyFocus).every(([k,v])=>tasks.get(k)?.objectives.some(o=>o.id===v));
    if (!valid) throw Error(ui("Квесты или цели не совпадают с вашим справочником. Сверьте версии Sherpa."));
    return {id, name:p.name.trim() as string, level:Number(p.level), tasks:p.tasks as Player["tasks"],
        objectivesDone:p.objectivesDone as Player["objectivesDone"], storyFocus:p.storyFocus as Player["storyFocus"],
        sharedAt:Date.parse(data.saved)};
}

export function overlaps(catalog: Task[], players: Player[], me: string, focus: (task:Task,player:Player)=>string|undefined = (t,p)=>p.storyFocus?.[t.id]) {
    const owner = players.find(p=>p.id===me);
    return catalog.flatMap(task=>{
        if (owner?.tasks[task.id]!=="active") return [];
        const friends = players.filter(p=>p.id!==me && p.tasks[task.id]==="active");
        if (!friends.length) return [];
        const common = task.objectives.filter(o=>!o.optional && !owner.objectivesDone[o.id] &&
            friends.some(p=>!p.objectivesDone[o.id] && (!task.chapter ||
                (focus(task,owner)===o.id && focus(task,p)===o.id))));
        return [{task,friends,common}];
    });
}
