import type { GameMap, MapPoint, Bundle } from "../types";

// Только известные обычные выходы ЧВК. Назначение по спавну проверяется отдельно.
const standard: Record<string,string[]> = {
    factory:["Ворота 3"],
    customs:["Перекресток","ЗБ-1011","Трейлерный парк"],
    interchange:["Выход на железной дороге","КПП МЧС"],
    woods:["Окраины","Южный пост ООН","Северный пост ООН"],
    lighthouse:["Южная дорога","Северный блокпост","Переход на Берег"],
    shoreline:["Тоннель","Переход на Маяк","Дорога На Таможню","ЖД-мост"],
    "ground-zero":["Спуск в подвал в Nakatani","Южный пост ООН","Пункт МЧС"],
    "streets-of-tarkov":["Упавший кран","Место крушения","Разрушенный дом","КПП у выставочного центра","Река в коллекторе","Лифт в стилобате"],
};

export function ordinary(map: GameMap, e: MapPoint) {
    return e.faction!=="scav" && !e.paid && !e.needsSwitch && !!standard[map.key]?.includes(e.name);
}

export function automatic(map: GameMap, inRaid: boolean, listed?: string[]) {
    return new Set(map.extracts.filter(e=>ordinary(map,e) &&
        (listed ? listed.includes(e.name) : !inRaid || map.key==="factory")).map(e=>e.name));
}

export function exitNote(map: GameMap, e: MapPoint, items:Bundle["items"]) {
    const n=e.name;
    if (ordinary(map,e)) return map.key==="factory"?"Без ключа":"Без предметов · проверьте список рейда";
    if (/Совм\./i.test(n)) return "Нужен дружественный Дикий";
    if (/Сигнал/.test(n)) return "Взять зелёную ракету и запустить в сигнальной зоне";
    if (map.key==="the-labyrinth" && n==="Путь наверх") return "После 10 минут рейда · проверить таймер";
    if (map.key==="icebreaker") return "Взять зелёную РСП и 2 400 € · вызвать вертолёт";
    if (e.paid) {
        const item=items[e.paid.item]?.name;
        const qty=e.paid.count.toLocaleString("ru-RU");
        if (/А-выход/i.test(n)) return "Проверить машину · взять деньги на проезд, базово "+qty+" ₽";
        return (/записка|карта минных|Ариадны/i.test(item??"")?"Найти в рейде · ":"Подготовить · ")+(item??"предмет для выхода")+" × "+qty;
    }
    if (/Вентиляционная шахта|Канализационный люк|Дыра в заборе/.test(n)) return "Снять рюкзак";
    if (map.key==="the-lab") return n==="Накопительный коллектор"?"Включить откачку и дождаться слива":/лифт/i.test(n)?"Подать питание и вызвать лифт":"Активировать панель и проверить ворота";
    if (/Ворота 0|Подвалы|медицинской палатки/.test(n)) return "Взять ключ от выхода с Завода";
    if (/Спуск со скалы|Тропа альпиниста|Тропа через перевал/.test(n)) return "Ледоруб Red Rebel и паракорд · снять бронежилет";
    if (n==="Двор-колодец") return "Проверить зелёный дым у входа";
    if (/Старая заправка|ЗБ-016/.test(n)) return "Проверить зелёный дым";
    if (n==="ЗБ-014") return "Ключ ЗБ-014 и зелёный дым";
    if (n==="ЗБ-1013") return "Включить питание и открыть дверь ключом от завода";
    if (n==="Д-2") return "Подать питание в бункере и нажать кнопку у двери";
    if (n==="Безопасная комната") return "Включить питание и применить карту #11SR";
    if (n==="Бронепоезд") return "Дождаться прибытия и отправления поезда";
    if (n==="Гермозатвор бункера" || e.needsSwitch) return "Активировать рубильник и успеть к выходу";
    if (/Лодка на причале/.test(n)) return "Проверить доступность лодки на месте";
    return "Условия не подтверждены · проверьте в игре";
}
