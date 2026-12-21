import type { Hazard } from "../types";
import centers from "./pits.json" with { type: "json" };

// Центры решёток на плане Лабиринта в игровых координатах (x, z).
// Состояние крышек неизвестно, оставляем небольшой запас по краям.
export function labyrinthPits(): Hazard[] {
    const r = 1.9;
    return centers.map(([x,z]) => ({
        type: "pit", name: "Яма с шипами", position: {x,y:0,z},
        outline: [[x-r,z-r], [x+r,z-r], [x+r,z+r], [x-r,z+r]],
    }));
}
