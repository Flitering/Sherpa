import type { StyledEntry } from "./styledMaps";
import lab from "../maps/Lab.svg?raw";
import labyrinth from "../maps/Labyrinth.svg?raw";
import ship from "../maps/Icebreaker.svg?raw";

// Файлы входят в сборку Sherpa. Из сети не загружаем SVG или разметку.
const uri = (svg: string) => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);

export function readAtlas(source: string) {
    const root = new DOMParser().parseFromString(source, "image/svg+xml").documentElement;
    const style = root.querySelector("style");
    const floors: Record<string, StyledEntry> = {};
    for (const group of Array.from(root.children)) {
        if (group.localName !== "g") continue;
        const key = group.getAttribute("data-tiles");
        const box = group.getAttribute("data-box");
        const focus = group.getAttribute("data-focus")?.split(" ").map(Number);
        const grid = group.getAttribute("data-grid")?.split(" ").map(Number);
        if (!key || !box || grid?.length !== 6 || !style || focus?.length !== 4 || ![...focus, ...grid].every(Number.isFinite)) throw Error("Повреждена схема этажа");
        const [x0, y0, nx, ny, ts, z] = grid;
        const svg = root.cloneNode(false) as SVGSVGElement;
        svg.setAttribute("viewBox", box);
        svg.setAttribute("width", String(nx * ts));
        svg.setAttribute("height", String(ny * ts));
        svg.append(style.cloneNode(true), group);
        group.removeAttribute("display");
        const encode = () => uri(new XMLSerializer().serializeToString(svg));
        const walk = group.querySelector('path[id^="walk-"]');
        if (!walk) throw Error("Нет контура проходимости");
        walk.remove();
        const plan = encode();
        group.querySelector('path[id^="plan-"]')!.setAttribute("d", walk.getAttribute("d")!);
        // Оставляем только фактическую площадь пола и штраф за крупное оборудование.
        // Декоративная кайма и маркировка не должны создавать мосты через стены.
        const equipment = group.querySelector(".equipment");
        const clipped = equipment?.parentElement?.cloneNode(false);
        if (equipment) clipped?.appendChild(equipment);
        group.replaceChildren(group.querySelector("defs")!, group.querySelector(".floor")!);
        if (clipped) group.append(clipped);
        svg.querySelector("style")!.textContent = `
            .floor { fill:white; fill-rule:evenodd }
            .equipment { fill:#303030; fill-rule:evenodd }
        `;
        floors[key] = {
            file: group.id, box: box.split(" ").map(Number) as [number, number, number, number], x0, y0, nx, ny, ts, z, plan, mask: encode(),
            focus: [focus[0], focus[1], focus[2], focus[3]],
        };
    }
    return floors;
}

export const atlas = { ...readAtlas(lab), ...readAtlas(labyrinth), ...readAtlas(ship) };
