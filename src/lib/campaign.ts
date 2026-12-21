import type { GameMap, Objective, Player, Task, Vec3, Zone } from "../types";
import translations from "./storyRu.json" with { type: "json" };
import marks from "./storyPoints.json" with { type: "json" };
import waypointIds from "./storyWaypointIds.json" with { type: "json" };

// szepiz/tarkov-quest-data • api/firstparty/story-marks.json + api/maps.json (Terminal) • CC0-1.0.
// Woods Crash Site: метка встроенной карты. Машина: двор на карте в статье
// https://escapefromtarkov.fandom.com/wiki/Accidental_Witness, сверено с планом Таможни.
// Карта источника хранит номер слоя, а не высоту игрока.
interface Mark { map: string; floor: number; pts: {x:number; z:number}[] }
const places: Record<string, {ru:string; places:Mark[]}> = marks;
// Связь UUID каталога с ориентирами. ID шага и сохранённый прогресс не меняются.
const waypointIdByStep: Record<string, string> = waypointIds;
const transits: Record<string, { map: string; name: string }> = {
    "76997f43-2232-44ed-ad89-9eeedff793d1": { map: "factory", name: "Переход на Лабораторию" },
    "6fd90ee9-748e-461e-ad1e-092f397d20fe": { map: "streets-of-tarkov", name: "Переход на Лабораторию" },
    "4ba2216c-616b-4999-bb1c-0e0a4ff74cb9": { map: "shoreline", name: "Переход на Лабиринт?" },
    "68e4dc6ce8f4a928b9c97683": { map: "shoreline", name: "Переход на Лабиринт?" },
};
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
    "68dbcd420aca9f0b68a4141a": "68cd71414bff4d23910fa1f7", // Осмотреть тело Моремана
    "68cd72da971ca7fba504335a": "68cd71414bff4d23910fa1f7", // Найти и забрать телефон Моремана
    "68cad2d7ab591bad52125950": "68cd71414bff4d23910fa1f7", // Забрать жетон одного из Богатырей
    "68ec65ef83e462b8d58bd965": "67e560b517db48126aa3489b", // Забрать жёсткий диск из машины Ржевского
    "68efb271fd3876d3ce82595e": "67e562960f167ed6145e0c93", // Осмотреть квартиру А. П.
    "67e56349cefdf8b088f2edc9": "67e562960f167ed6145e0c93", // Войти в тайную комнату в квартире А. П.
    "68efb30da8559201e9692841": "67e562960f167ed6145e0c93", // Изучить документы TerraGroup в кабинете А. П.
    "68e3cfb56d2dff9ad6b618a4": "68bc6bb66bdc2ed0e15d1762", // Осмотреть разгромленную комнату сектантов в шале
    "68e3bbd3c0923a97a98a163c": "68bc683e2e2cb4ecf0c534e8", // Осмотреть дом сектантов со знаком Ока мира
    "68e5976a0a045554d26a7d8c": "68bc7db61eac78aabb22522c", // Тщательно осмотреть станцию ARRS 14-4 «КОРД»
    "6907e6e7dfe4440eca8e7c4b": "68f117d2c52671056c769396", // Осмотреть квартиру
    "68f11ad800eefa59290cede0": "68f117d2c52671056c769396", // Прочитать документы в квартире сообщника Лыжника
    "68f3c0fa5c45556144c8ae24": "68f3c0bd71c8131919a831b9", // Осмотреть подъезд дома Анастасии
    "6907f9955766c2f7c917f84e": "68f3c1a2c82e41734e534113", // Забрать вещи курьера Паши
    "68f3c48fd6712209faa7b385": "68f3c3b9840a2e65ebc7fee1", // Осмотреть бытовку Решалы
    "68f3c4a12ae2a7bb9c6a7c8a": "68f3c3b9840a2e65ebc7fee1", // Забрать рабочие записи Решалы
    "the-ticket-opt-2": "the-ticket-opt-1", // Поискать в лагере улики, раскрывающие их планы
    "the-ticket-opt-5": "the-ticket-opt-4", // Поговорить со Смотрителем Маяка
    "the-ticket-opt-8": "the-ticket-opt-4", // Передать материалы Смотрителю Маяка
    "the-ticket-main-26": "the-ticket-opt-4", // Обратиться к Смотрителю Маяка за доступом в Терминал
    "wiki-the-ticket-5okl0u": "the-ticket-opt-4", // Передать Смотрителю Маяка военную флешку со сводными данными
    "wiki-the-ticket-1arvcc1": "the-ticket-opt-4", // Передать Смотрителю Маяка 100 жетонов ЧВК
    "wiki-the-ticket-16g7834": "the-ticket-opt-4", // Доложить Смотрителю Маяка
    "69bab5811e7544b19ccd5e90": "69bab557f31c7fb31a72591e", // Перебить цепь на двери на крыше машинного отделения зарядом СЗ-1
    "69bab59e8e59c8f34c271c22": "69bab557f31c7fb31a72591e", // Войти в надстройку с крыши машинного отделения
    "69bbfae89ce356593c0e2f45": "69bab557f31c7fb31a72591e", // Перебить цепь на двери на крыше машинного отделения зарядом СЗ-1
    "69bbfae89ce356593c0e2f4f": "69bbfae89ce356593c0e2f4c", // Ввести верный код доступа
    "69bc101d3367f489d59e77ca": "69bbfd1f4a8e7c1bc4896ea2", // Обыскать полки в отсеке C-1
    "69bc101598f575dac79155a7": "69bbfd1f4a8e7c1bc4896ea2", // Обыскать место у рабочего стола в отсеке C-1
    "69bc102d23d5c5d97d6bdf42": "69bbfd1f4a8e7c1bc4896ea2", // Обыскать серверы в отсеке C-1
    "69bbfd92150877f45d94dbe1": "69ba8edc64dd474d456ab839", // Найти и забрать карту доступа в машинное отделение
};
const labels: Record<string,string> = translations;
const requirements: Record<string,string> = {
  "TerraGroup science office key": "Ключ от научного кабинета TerraGroup",
  "Local network hacking device": "Устройство взлома локальной сети",
  "Cult victim's apartment key": "Ключ от квартиры жертвы сектантов",
  "Cultist priest's note, Dorm room 314 marked key / Abandoned factory marked key / RB-BK marked key / RB-PKPM marked key / RB-VO marked key": "Записка жреца и один из меченых ключей от комнаты 314, заброшенного завода, РБ-БК, РБ-ПКПМ или РБ-ВО",
  "Toolset": "Набор инструментов",
  "Secure Flash drive": "Защищённая флешка",
  "Dorm room 110 key": "Ключ от комнаты 110 общежития",
  "Zmeisky 3 apartment key": "Ключ от квартиры на Змейском, 3",
  "Knossos LLC facility key": "Ключ от комплекса ООО «Кносс»",
  "Observation Room key": "Ключ от комнаты наблюдения",
  "Compartment C-1 keycard": "Карта доступа в отсек C-1",
  "BBQ-S43 gas torch": "Газовая горелка BBQ-S43",
  "Complete task: Hangover": "Выполнить задание «Похмелье»"
};
export const campaignNeeds = (text?: string) => text ? requirements[text] ?? text : undefined;
export const campaignText = (id: string) => places[id]?.ru ?? labels[id];
// Проходимые точки у границ недоступных областей в текущем атласе.
// Сама цель остаётся на исходном месте. Не достраиваем дорогу сквозь стену.
const keycard = { x: -1.76, z: 23.19 };
const chainedDoor = { x: -9.44, z: 19.99 };
const approaches: Record<string, Pick<Vec3,"x"|"z">> = {
    "68c6aa469b0217ce22d6fb0b": { x: -173.35, z: -349.82 }, // кабинеты руководства
    "69ba8edc64dd474d456ab839": keycard,
    "69bab5121a15490f84594dcb": keycard,
    "69ba8ef59b8dfa643e494308": chainedDoor,
    "69bab557f31c7fb31a72591e": chainedDoor,
    "69bbfae89ce356593c0e2f47": chainedDoor,
};

export function campaignZones(id: string, maps: GameMap[], keyOf: (map: string) => string): Zone[] {
    id = waypointIdByStep[id] ?? id;
    if (!Object.hasOwn(places, id)) id = landmarks[id] ?? id;
    const transit = transits[id];
    if (transit) {
        const map = maps.find(m => m.key === transit.map);
        const point = map?.transits?.find(p => p.name === transit.name);
        if (point) return [{ map: transit.map, position: point.position, outline: point.outline, approx: true }];
    }
    const exit = id === "wiki-the-ticket-1s27h1l" ? "Friendship Bridge (Co-Op)"
        : id === "wiki-the-ticket-1snh2j9" ? "Scav Lands (Co-Op)" : undefined;
    if (exit || id === "wiki-boreas-1afus3r") {
        const map = maps.find(m => m.key === (exit === "Friendship Bridge (Co-Op)" ? "woods" : "reserve"));
        const point = exit ? map?.extracts.find(p => p.nameEn === exit) : map?.transits.find(p => p.name === "Переход на Лес");
        return map && point ? [{map:map.key, position:point.position, outline:point.outline, approx:true}] : [];
    }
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
        const approach = approaches[id];
        return [{
            map:key, position: approach ? {...approach, y} : position,
            landmark: approach ? position : undefined, outline, approx:true,
        }];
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
            return p && [p.x,p.y,p.z].every(Number.isFinite) ? {...z, position:p, landmark:undefined, outline:undefined, approx:false} : z;
        });
        return { ...o, zones };
    }) });
}
