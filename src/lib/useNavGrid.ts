import { dataUrl } from "./desktop";
import { useEffect, useState } from "react";
import type { GameMap } from "../types";
import { buildNavGrid, PathService } from "./navgrid";
import { indoor } from "./indoor";
import { IndoorRoutes } from "./indoorRoutes";
import { loadStyled, usePlanRevision } from "./styledMaps";

const svgCache = new Map<string, Promise<string>>();

/** SVG карты (один запрос на файл за сеанс). */
export function loadSvgText(path: string): Promise<string> {
    let p = svgCache.get(path);
    if (!p) {
        p = fetch(dataUrl(path)).then((r) => {
            if (!r.ok) throw new Error(`${r.status}`);
            return r.text();
        });
        p.catch(() => svgCache.delete(path));
        svgCache.set(path, p);
    }
    return p;
}

export type NavStatus = "none" | "loading" | "ready" | "error";

/** Сервис путей по SVG или по локальным планам помещений. */
export function useNavGrid(map: GameMap | undefined) {
    const revision = usePlanRevision();
    const [svc, setSvc] = useState<PathService | IndoorRoutes | null>(null);
    const [status, setStatus] = useState<NavStatus>("none");

    useEffect(() => {
        setSvc(null);
        if (!map || (!map.display.svgPath && !indoor(map.display))) {
            setStatus("none");
            return;
        }
        setStatus("loading");
        let cancelled = false;
        let created: PathService | IndoorRoutes | null = null;
        const service = map.display.svgPath
            ? loadSvgText(map.display.svgPath).then(text => buildNavGrid(map, text)).then(grid => new PathService(grid))
            : loadStyled().then(index => index[map.display.tilePath!] ? new IndoorRoutes(map, index) : null);
        service
            .then(result => {
                if (cancelled) return result?.dispose();
                if (!result) return setStatus("none");
                created = result;
                setSvc(created);
                setStatus("ready");
            })
            .catch((e) => {
                console.warn("Сетка проходимости не построена:", e);
                if (!cancelled) setStatus("error");
            });
        return () => {
            cancelled = true;
            created?.dispose();
        };
    }, [map, revision]);

    return { svc, status };
}
