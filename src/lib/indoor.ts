import { ui } from "./i18n.ts";
import type { MapDisplay, MapLabel, Vec3 } from "../types";
import { onLevel } from "./crs";

export function indoor(d: MapDisplay) {
    return !d.svgPath && !!d.tilePath && ["the-lab", "the-labyrinth", "icebreaker"].includes(d.key);
}

// У ледокола базовая картинка повторяется в списке палуб.
export function floorIndex(d: MapDisplay, point: Vec3) {
    if (!indoor(d)) return -1;
    const i = d.layers.findIndex(l => l.tilePath && l.extents && onLevel(point, l.extents));
    if (i >= 0) return d.layers[i].tilePath === d.tilePath ? -1 : i;
    // В данных палуб высоты округлены до дециметров.
    if (d.key === "icebreaker") {
        const near = d.layers.findIndex(l => l.extents?.some(e => point.y >= e.height[0] - 0.05 && point.y <= e.height[1] + 0.05));
        if (near >= 0 && d.layers[near].tilePath !== d.tilePath) return near;
    }
    return -1;
}

export function floorPath(d: MapDisplay, p: Vec3) {
    return d.layers[floorIndex(d, p)]?.tilePath ?? d.tilePath;
}

// Старые комплекты данных сохраняли координаты, но теряли высоты подписей.
const upperLab = new Set(["Administrative Office", "Security Office", "Security #1", "Security #2", "Conference Room",
    "Cafeteria", "Offices #1", "Offices #2", "Infirmary Lvl 2", "Sterile Laboratory", "Control Room", "Corridor To Building #2"]);

export function labLabel(label: MapLabel, floor: string | undefined) {
    const low = label.bottom ?? (upperLab.has(label.text) ? 3 : label.text === "Boiler Room" ? -1000 : -0.8);
    const high = label.top ?? (upperLab.has(label.text) ? 1000 : 2);
    const height = floor === "Technical" ? -3 : floor === "Second Level" ? 5 : 0;
    return low <= height && height <= high;
}

// Подписи хранятся в игровых метрах. На старых комплектах этих ориентиров нет.
export function floorLabels(display: MapDisplay, url?: string): MapLabel[] {
    if (display.labels.length || !url) return display.labels;
    const label = (text: string, x: number, z: number, size = 70) => ({ text, x, z, size, rotation: 0 });
    if (display.key === "the-labyrinth") return [
        label(ui("Центральный зал"), 2.5, 22), label(ui("Западный тоннель"), -9, -33, 40),
        label(ui("Галерея"), 9, 28, 40), label(ui("Восточный тоннель"), 8, 62, 40),
    ];
    if (display.key !== "icebreaker") return display.labels;
    const deck = Number(url.split("/").at(-4)?.slice(0, 2));
    // Палубы в порядке номеров на планах. При наложении остаются крупные подписи.
    const pin = (key: string, x: number, z: number, size = 58) => label(ui(key), x, z, size);
    const central = pin("Центральный трап", 0, 36.5);
    const aft = pin("Кормовой трап", 6, -20.5);
    const side = pin("Бортовой трап", 9.5, -10.5, 44);
    const passage = pin("Проход вдоль борта", -10, 9, 44);
    const decks: MapLabel[][] = [
        [pin("Пункт управления", 2.6, -19.5, 70), pin("К двигателям", -1.6, -19.5, 44)],
        [pin("Машинное отделение", 0, -10, 70), aft, pin("Верхний ярус", 7, 0)],
        [pin("Верхний ярус", 0, 3, 70), aft, side, pin("К двигателям", -8, -15)],
        [pin("Нижние насосы", 0, -6, 70), aft, side, pin("Переход", 0, 3)],
        [pin("Топливные насосы", 0, 3, 70), aft, pin("К складу", -2, -24, 44)],
        [pin("Склад", 0, 29, 70), pin("Пост охраны", 0, 47), central, aft,
            pin("Вход в машинное отделение", 4, 18), pin("К насосам", 9, -6, 44)],
        [pin("Лазарет", 0, 30, 70), central, pin("К вертолёту", 0, -46, 70),
            pin("Бортовой трап", 10, -31), pin("Бортовой трап", -10, -31), pin("Проход вдоль борта", 14, 9, 44)],
        [pin("Вертолётная площадка", 0, -55, 70), pin("Трап 06 / 08", 0, 38, 70),
            pin("Спасательные шлюпки", 14, 0), pin("Переход", 0, -31)],
        [pin("Спортзал", 0, 30, 70), pin("Столовая", 0, 47, 70), central,
            pin("К надстройке", -10, 16), passage],
        [pin("Каюты", 8, 26, 70), pin("Каюты", -9, 34, 44), central, pin("Жилой отсек", 0, 47), passage],
        [pin("Каюты", -10, 26, 70), pin("Каюты", 10, 38, 44), central, pin("Кодовая дверь", -6.4, 17.6)],
        [pin("Жилой отсек", 0, 17, 70), pin("Каюты", 10, 26), pin("Каюты", -10, 34), central],
        [pin("Офицерские каюты", 0, 45, 70), pin("Отсек C-1", -5.5, 23, 70),
            pin("К наружным трапам", 0, 17), central],
        [pin("Наружная галерея", 0, 45, 70), pin("К мостику", 10, 34), pin("К мостику", -10, 34),
            pin("К офицерской палубе", 0, 17)],
        [pin("Мостик", 0, 41, 70), pin("На крышу", 6.8, 34), pin("Боковая дверь", 7.5, 39, 44),
            pin("Наружная галерея", 0, 17)],
        [pin("Крыша мостика", 0, 42, 70), pin("Люк в рубку", -1.55, 36, 70), pin("Мачта", 0, 21)],
    ];
    return decks[deck] ?? [];
}

export const LEVEL_RU: Record<string, string> = {
    "2nd Floor": "2 этаж",
    "3rd Floor": "3 этаж",
    "4th Floor": "4 этаж",
    "5th Floor": "5 этаж",
    Underground: "Подвал",
    Tunnels: "Тоннели",
    Bunkers: "Бункеры",
    Garage: "Гараж",
    "Second Level": "2 этаж",
    Technical: "Техэтаж",
    Infirmary: "Лазарет",
    Helipad: "Вертолётная",
    "Gym/Canteen": "Спортзал/Столовая",
    "Accommodation (lower)": "Каюты (низ)",
    "Accommodation (mid)": "Каюты (сред.)",
    "Accommodation (upper)": "Каюты (верх)",
    "Officers' Deck": "Палуба офицеров",
    "Stairs (blocked)": "Наружная галерея",
    Bridge: "Мостик",
    "Bridge Roof": "Крыша мостика",
    "Control Room": "Пункт управления",
    "Engine Room": "Машинное отделение",
    "Engine Room (upper)": "Машинное (верх)",
    "Fuel Pumps (lower)": "Топливные насосы (низ)",
    "Fuel Pumps": "Топливные насосы",
    "Storage/Security": "Склад/Охрана",
};
