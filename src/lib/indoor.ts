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
    const cabins = label(ui("Каюты"), 6.6, 28);
    const marks = [
        label(ui("Пункт управления"), 0, -19), label(ui("Машинное отделение"), 0, -10),
        label(ui("Верхний ярус"), 4, -24), label(ui("Нижние насосы"), 0, -24),
        label(ui("Топливные насосы"), 4, -24), label(ui("Склад"), 0, 28),
        label(ui("Лазарет"), 0, 29), label(ui("Вертолётная площадка"), 0, -48),
        label(ui("Спортзал и столовая"), 0, 30), cabins, cabins, label(ui("Каюты"), 0, 16),
        label(ui("Офицерские каюты"), 0, 45), label(ui("Наружная галерея"), 0, 45),
        label(ui("Мостик"), 0, 40), label(ui("Крыша мостика"), 0, 41),
    ];
    if (deck === 7) return [marks[deck], label(ui("Лестница 06 / 08"), 0, 46)];
    return marks[deck] ? [marks[deck]] : [];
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
