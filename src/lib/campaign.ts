import type { GameMap, Objective, Player, Task, Vec3, Zone } from "../types";
import marks from "./storyPoints.json" with { type: "json" };

// szepiz/tarkov-quest-data • api/firstparty/story-marks.json • CC0-1.0.
// Карта источника хранит номер слоя, а не высоту игрока.
interface Mark { map: string; floor: number; pts: {x:number; z:number}[] }
const places: Record<string, {ru:string; places:Mark[]}> = marks;
// Повторные посещения. Заимствуем только ориентир, прогресс у каждого шага свой.
const landmarks: Record<string,string> = {
    "the-ticket-main-31":"68c6a5ed545269faf1c4b157",
    "wiki-the-ticket-2ac2h":"68c6a5ed545269faf1c4b157",
    "wiki-the-ticket-2ac2i":"68c6a5ed545269faf1c4b157",
    "wiki-the-ticket-1cyhk1l":"68de73eb5084448b61a168df",
    "the-ticket-main-24":"68de73eb5084448b61a168df",
    "6915bb41efc107ce960110e5":"68cd423a99a8769285aa4a30",
    "68f0f88d1684e5a7eecbac40":"68f0f7d9a3fa68269236e047",
    "68f0ff6bb0c5f1c1e59ee772":"68f0f7d9a3fa68269236e047",
    "68f10ca30e1534718d91279f":"68f0f7d9a3fa68269236e047",
    "6914d59b1bd36f988e0d95be":"68e57f11020d1274f717efaf",
    "6932f2bc6527b555a335e292":"68e57f11020d1274f717efaf",
    "6907cf0a8bade80b86f79c5d":"68e4dc6ce8f4a928b9c97683",
};
const labels: Record<string,string> = {
    "sec-the-ticket-ydyc43":"Кейс отдан Прапору в главе «Небеса в огне»",
    "sec-the-ticket-pzkouc":"После получения кейса",
    "sec-the-ticket-1lpq914":"Предложение Кермана принято",
    "sec-the-ticket-7ffitg":"Вы согласились искать улики для Кермана",
    "sec-the-ticket-9d65fu":"Вы отказались от предложения Кермана",
    "sec-the-ticket-1svrewj":"Кейс передан Прапору",
    "sec-the-ticket-1uay2dd":"Кейс оставлен себе",
    "sec-the-ticket-1u2hg7d":"Истёк срок выполнения заданий Прапора",
    "sec-the-ticket-zbnrky":"Вы приняли предложение Кермана, но отказались искать улики",
    "sec-the-ticket-35jbmp":"Главная улика из «Они уже здесь» упущена",
    "sec-the-ticket-1gufdt5":"Главная улика из «Они уже здесь» получена",
    "sec-the-ticket-1qfhivu":"Керман получил две главные улики, от дальнейшей передачи вы отказались",
    "sec-the-ticket-1uay2de":"Кейс оставлен себе",
    "sec-the-ticket-qijri2":"Задания Прапора завершены или кейс передан ему",
    "sec-the-ticket-1dh09us":"Общие действия для всех концовок",
    "sec-boreas-1svrewj":"Кейс передан Прапору",
    "sec-boreas-1uay2dd":"Кейс оставлен себе",
    "sec-boreas-ex8jjt":"Глава «Небеса в огне» ещё не завершена",
    "sec-boreas-t4xex1":"После The Price of Independence",
    "sec-boreas-2adjrw":"После Choose Your Friends Wisely",
    "sec-boreas-ej2upm":"Не выполнено ни The Price of Independence, ни Choose Your Friends Wisely",
    "sec-boreas-1s3qknz":"После Stick to It",
    "sec-boreas-xv61im":"После A Bitter Victory",
    "6895bc04162304804bdc056e":"Выжить и выйти с Эпицентра",
    "68c01c6c954650cf2b48bbea":"Расспросить торговцев об упавшем самолёте",
    "68dea804e88b45b0ecefa10d":"Найти следы спецотряда BEAR",
    "68ec51edb0e734a60d7544bd":"Узнать больше о Неуслышанных",
    "68e79075869625375c90c382":"Поговорить с Механиком об электромагнитном импульсе",
    "68bc6cee5d6a14b608a68e4e":"Узнать больше о жертве",
    "68e3aa759490da153915d7bb":"Расспросить торговцев о подземном комплексе",
    "the-ticket-main-1":"Построить разведцентр первого уровня",
    "69a05f6893647652e0182471":"Узнать у торговцев о связи TerraGroup и Paradigm Shipping",
    "the-ticket-main-31":"Прибыть ко входу в порт Терминал",
    "wiki-the-ticket-2ac2h":"Выйти на дорогу к порту Терминал",
    "wiki-the-ticket-2ac2i":"Выйти на дорогу к порту Терминал",
    "wiki-the-ticket-1cyhk1l":"Приложить карту к считывателю домофона",
    "the-ticket-main-24":"Приложить RFID-карту к домофону Терминала на Берегу",
    "6915bb41efc107ce960110e5":"Обыскать заставу «Гнездо»",
    "68f0f88d1684e5a7eecbac40":"Прочитать записку на двери Козлова",
    "68f0ff6bb0c5f1c1e59ee772":"Попасть в комнату Козлова",
    "68f10ca30e1534718d91279f":"Осмотреть комнату Козлова",
    "6914d59b1bd36f988e0d95be":"Забрать флешку со станции ARRS",
    "6932f2bc6527b555a335e292":"Забрать флешку со станции ARRS",
    "6907cf0a8bade80b86f79c5d":"Войти в подземный комплекс",
    "wiki-the-ticket-1s27h1l":"Выйти через совместный выход «Мост дружбы» на Лесу",
    "wiki-the-ticket-1snh2j9":"Выйти через совместный выход «Дикие места» на Резерве",
    "wiki-boreas-1afus3r":"Запустить жёлтую ракету у перехода с Резерва на Лес, если «Небеса в огне» не завершены",
    "the-ticket-opt-10":"Уничтожить 15 целей за один рейд на Развязке",
    "wiki-the-ticket-srsk4u":"Уничтожить 4 ЧВК за один рейд",
    "wiki-the-ticket-upus30":"Уничтожить 5 ЧВК за один рейд на Развязке",
    "wiki-the-ticket-2f3qsj":"Уничтожить 5 ЧВК за один рейд на Берегу",
};
export const campaignText = (id: string) => places[id]?.ru ?? labels[id];
export function campaignZones(id: string, maps: GameMap[], keyOf: (map: string) => string): Zone[] {
    const exit = id === "wiki-the-ticket-1s27h1l" ? "Friendship Bridge (Co-Op)"
        : id === "wiki-the-ticket-1snh2j9" ? "Scav Lands (Co-Op)" : undefined;
    if (exit || id === "wiki-boreas-1afus3r") {
        const map = maps.find(m => m.key === (exit === "Friendship Bridge (Co-Op)" ? "woods" : "reserve"));
        const point = exit ? map?.extracts.find(p => p.nameEn === exit) : map?.transits.find(p => p.name === "Переход на Лес");
        return map && point ? [{map:map.key, position:point.position, outline:point.outline, approx:true}] : [];
    }
    if (!Object.hasOwn(places,id)) id = landmarks[id] ?? id;
    if (!Object.hasOwn(places, id)) return [];
    return places[id].places.flatMap(({map, floor, pts}) => {
        const key = keyOf(map);
        const display = maps.find(m => m.key === key)?.display;
        if (!display || !pts.length) return [];
        // У источника палубы идут снизу вверх, в Sherpa список начинается с лазарета.
        const deck = key === "icebreaker" ? [1,4,7,10,13,17,19.2,21,24,27,30,33,36,39,42,45][floor+1] : undefined;
        const extent = display.layers[floor]?.extents?.[0]?.height;
        const y = deck ?? (key === "the-lab" ? [5.5,-4][floor] ?? 0 :
            !extent || (extent[0] <= 0 && extent[1] >= 0) ? 0 :
            extent[1] >= 1000 ? extent[0]+1.5 : extent[0] <= -1000 ? extent[1]-1.5 :
            (extent[0]+extent[1])/2);
        const position = { x: 0, y, z: 0 };
        for (const p of pts) { position.x += p.x / pts.length; position.z += p.z / pts.length; }
        const outline = pts.length >= 3 ? pts.map(p => [p.x,p.z] as [number,number]) : undefined;
        return [{map:key, position, outline, approx:true}];
    });
}

export function currentStep(task: Task, player: Player) {
    const selected = player.storyFocus?.[task.id];
    const pending = (o: Objective) => !player.objectivesDone[o.id];
    const focus = task.objectives.find(o => o.id === selected);
    if (focus && pending(focus)) return focus;
    const section = focus?.storyStep?.section;
    if (section) {
        // Не перескакивать на взаимоисключающую ветку после последнего шага.
        for (const step of task.objectives.slice(task.objectives.indexOf(focus!) + 1)) {
            if (step.storyStep?.section !== section) break;
            if (pending(step) && !step.optional) return step;
        }
        return undefined;
    }
    return task.objectives.find(o => pending(o) && !o.optional && !o.storyStep?.conditional);
}

export function storyOwner(task: Task, player: Player, o: Objective) {
    return !task.chapter || currentStep(task, player)?.id === o.id;
}

export type Corrections = Record<string, Vec3>;
export function correctedTasks(tasks: Task[], edits: Corrections) {
    return tasks.map(task => !task.chapter ? task : { ...task, objectives: task.objectives.map(o => {
        const zones = o.zones?.map((z,i) => {
            const p = edits[o.id + "/" + z.map + "/" + i];
            return p && [p.x,p.y,p.z].every(Number.isFinite) ? {...z, position:p, outline:undefined, approx:false} : z;
        });
        return { ...o, zones };
    }) });
}
