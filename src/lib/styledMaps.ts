// Схемы Sherpa и резервные планы из локального набора данных.
import { useSyncExternalStore } from "react";
import { renderPlan, prefix, readEdits, type Box } from "./mapEdits";
import L from "leaflet";
import type { MapDisplay } from "../types";
import { makeCRS } from "./crs";
import { dataUrl } from "./desktop";

export interface StyledEntry {
    file: string;
    box?: Box;
    artwork?: { box: Box; x0: number; y0: number; nx: number; ny: number; ts: number; z: number };
    plan?: string;
    focus?: [number, number, number, number];
    mask?: string;
    z: number;
    x0: number;
    y0: number;
    nx: number;
    ny: number;
    ts: number;
}

let index: Promise<Record<string, StyledEntry>> | null = null;

/** Индекс схем по шаблону адреса тайлов слоя. */
export function loadStyled(): Promise<Record<string, StyledEntry>> {
    if (!index) {
        const fallback = fetch(dataUrl("maps/styled/index.json"))
            .then(r => r.ok ? r.json() : {})
            .catch(() => ({}));
        index = Promise.all([fallback, import("./atlas")]).then(([local, { atlas }]) => ({ ...local, ...atlas }));
    }
    return index;
}

/** Сбросить после обновления данных. */
export function resetStyled() {
    index = null;
}

export const styledUrl = (e: StyledEntry) => e.plan && e.box
    ? renderPlan(e.plan, readEdits(e.file, e.box)) : e.plan ?? dataUrl(e.file);

let revision = 0;
const listeners = new Set<() => void>();
export function refreshPlans() {
    revision++;
    listeners.forEach(fn => fn());
}
window.addEventListener("storage", e => {
    if (!e.key || e.key.startsWith(prefix)) refreshPlans();
});
function subscribe(fn: () => void) {
    listeners.add(fn);
    return () => { listeners.delete(fn); };
}
export const usePlanRevision = () => useSyncExternalStore(subscribe, () => revision);

/** Границы картинки на карте: тайл (x, y) зума z занимает пиксели [x·ts, (x+1)·ts] проекции. */
export function styledBounds(display: MapDisplay, e: StyledEntry, tiles = false): L.LatLngBounds {
    const frame = !tiles && e.artwork ? e.artwork : e;
    const crs = makeCRS(display);
    return L.latLngBounds(crs.pointToLatLng(L.point(frame.x0 * frame.ts, frame.y0 * frame.ts), frame.z), crs.pointToLatLng(L.point((frame.x0 + frame.nx) * frame.ts, (frame.y0 + frame.ny) * frame.ts), frame.z));
}
