import { ui, pointName } from "../lib/i18n";
import { exitSvg } from "../lib/exitIcon";
import type { Section } from "../lib/passages";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import type { Bundle, GameMap, LayerExtent, MapLayer, Vec3 } from "../types";
import { fromLatLng, makeCRS, onLevel, toBounds, toLatLng } from "../lib/crs";
import { objectivePoints } from "../lib/quests";
import type { RaidPlan } from "../lib/raids";
import type { PlayerFix } from "../lib/navigator";
import { labelRu } from "../lib/labels-ru";
import { loadSvgText } from "../lib/useNavGrid";
import { layerRu, type DetailRoute } from "../lib/navdetail";
import { heatmapFor } from "../lib/heatmap";
import { classifyHazards, type HazardClasses } from "../lib/hazards";
import { MapEditor } from "./MapEditor";
import { usePlanRevision, loadStyled, styledBounds, styledUrl, type StyledEntry } from "../lib/styledMaps";
import { safeColor } from "../lib/store";
import { floorIndex, indoor, floorLabels, labLabel, LEVEL_RU } from "../lib/indoor";
import "./indoor.css";

export interface MapFocus {
    edit?: string;
    position: Vec3;
    seq: number;
    /** Карта, на которой выбрана точка: на другой карте фокус не применяется. */
    mapKey: string;
}

interface Props {
    bundle: Bundle;
    map: GameMap;
    plan: RaidPlan;
    /** null — показывать все рейды одинаково. */
    selectedRaid: number | null;
    doneStops: Set<string>;
    targetStop?: string;
    otherTasks: Bundle["tasks"];
    showOther: boolean;
    showExtracts: boolean;
    showLabels: boolean;
    showHazards: boolean;
    /** Выходы, доступные в этом рейде (по названию). undefined — все. */
    availableExtracts?: Set<string>;
    fix?: PlayerFix;
    /** Путь игрок → цель (навигатор). */
    section?: Section;
    straight: boolean;
    guide?: [number, number][];
    /** Подробный маршрут к цели: подход, участки по этажам, входы и лестницы. */
    detail?: DetailRoute;
    follow: boolean;
    onTakeTask: (taskId: string) => void;
    focus?: MapFocus;
    onCorrect: (id:string, position?:Vec3) => void;
    onSelectStop: (stopId: string, raid: number) => void;
    /** В рейде: на этом месте предмета нет — убрать место и перестроить маршрут. */
    onMarkEmpty?: (stopId: string, point: Vec3) => void;
    /** Симулятор движения (отладка): след прогона и отметка, что позиция нарисована сама. */
    simTrail?: Vec3[];
    sim?: boolean;
    /**
     * Симулятор (отладка): позиция игрока по клику. Клик по маркеру цели до карты не доходит,
     * поэтому выбор цели не ломается. Маркер игрока в этом случае можно перетянуть.
     */
    onPlace?: (p: Vec3) => void;
}


export default memo(MapView);

function stairMarker(g: L.LayerGroup, section: Section) {
    const end = section.points[section.points.length - 1];
    if (!end || !section.stair) return;
    L.marker(toLatLng({ x: end[0], z: end[1] }), {
        icon: L.divIcon({ className: "detail-ev stair", html: escapeHtml(section.stair), iconSize: [0, 0] }),
        zIndexOffset: 1500,
    }).bindTooltip(ui(section.transition ?? "Лестница") + " · " + escapeHtml(section.stair)).addTo(g);
}

function MapView(props: Props) {
    const { map: gameMap } = props;
    const display = gameMap.display;
    const inside = indoor(display);
    const el = useRef<HTMLDivElement>(null);
    const lmap = useRef<L.Map>();
    const layers = useRef<Record<"labels" | "hazards" | "extracts" | "other" | "raids" | "player", L.LayerGroup>>({} as never);
    const detailLayer = useRef<L.LayerGroup>();
    /** Счётчик пересоздания карты: слои перерисовываются после смены локации/подложки. */
    const [mapGen, setMapGen] = useState(0);
    const base = useRef<{ svg?: SVGSVGElement; image?: L.ImageOverlay; url?: string; tile?: L.TileLayer; styled?: L.ImageOverlay; styledIdx?: Record<string, StyledEntry> }>({});
    const [level, setLevel] = useState(-1);
    const [svgReady, setSvgReady] = useState(0);
    const [zoom, setZoom] = useState(0);
    const [detailMode, setDetailMode] = useState<"auto" | "plan" | "hd">("plan");
    const [tileError, setTileError] = useState(false);
    const hasBoth = !!display.svgPath && !!display.tilePath;
    const [style, setStyle] = useState<"svg" | "tile">("svg");
    const useTile = !!display.tilePath && (!display.svgPath || style === "tile");

    const levels: MapLayer[] = useMemo(() => display.layers.filter((l) => l.svgLayer || l.tilePath), [display]);
    const decks = useMemo(() => levels.map((l, i) => ({
        id: l.tilePath === display.tilePath ? -1 : i, name: ui(LEVEL_RU[l.name] ?? l.name), y: l.extents?.[0]?.height[0] ?? 0,
    })).sort((a, b) => a.y - b.y), [levels, display]);
    const taskFloors = new Set<number>();
    if (display.key === "icebreaker") {
        for (const raid of props.plan.raids) {
            for (const step of raid.steps) {
                if (!props.doneStops.has(step.stop.id)) {
                    for (const point of step.stop.points) taskFloors.add(floorIndex(display, point.position));
                }
            }
        }
    }
    const deck = decks.findIndex(d => d.id === level);
    const floorUrl = levels[level]?.tilePath ?? display.tilePath;
    const revision = usePlanRevision();
    const editable = floorUrl ? base.current.styledIdx?.[floorUrl] : undefined;
    const [editor, setEditor] = useState<{ entry: StyledEntry; title: string } | null>(null);
    const showHD = inside && (detailMode === "hd" || (detailMode === "auto" && zoom >= 4));
    const activeExtents: LayerExtent[] | undefined = useMemo(() => {
        if (level >= 0) return levels[level]?.extents;
        return display.heightRange ? [{ height: display.heightRange }] : undefined;
    }, [level, display, levels]);

    // Масштаб меняем только при ручном выборе палубы. Слежение сохраняет зум игрока.
    function selectDeck(id: number) {
        setLevel(id);
        const url = levels[id]?.tilePath ?? display.tilePath;
        const box = url && base.current.styledIdx?.[url]?.focus;
        if (!box || props.follow || display.coordinateRotation !== 180) return;
        // На Ледоколе единица SVG равна 0,1 м, ось x направлена влево.
        const [x, z, width, height] = box;
        const bounds = toBounds([[-x / 10, z / 10], [-(x + width) / 10, (z + height) / 10]]);
        lmap.current?.fitBounds(bounds, {
            animate: false, maxZoom: 5, paddingTopLeft: [30, 56], paddingBottomRight: [30, 88],
        });
    }

    // ---- создание карты ----
    useEffect(() => {
        if (!el.current) return;
        const bounds = toBounds(display.bounds);
        const m = L.map(el.current, {
            crs: makeCRS(display),
            zoomSnap: 0.25,
            wheelPxPerZoomLevel: 120,
            attributionControl: false,
            minZoom: display.minZoom,
            maxZoom: Math.max(7, display.maxZoom),
            maxBounds: bounds.pad(0.4),
        });
        lmap.current = m;
        setLevel(-1);
        setDetailMode("plan");

        let cancelled = false;
        if (useTile && display.tilePath) {
            const addTiles = () => {
                base.current.tile = L.tileLayer(display.tilePath!, {
                    tileSize: display.tileSize ?? 256,
                    bounds,
                    maxNativeZoom: display.maxZoom,
                    maxZoom: Math.max(7, display.maxZoom),
                }).addTo(m);
                base.current.tile.bringToBack();
            };
            if (display.svgPath) addTiles(); // «спутник» у карт со схемой
            else
                // У поэтажных планов Sherpa и тайлов HD одна координатная сетка.
                loadStyled().then((idx) => {
                    if (cancelled) return;
                    const e = idx[display.tilePath!];
                    if (!e) return addTiles();
                    base.current.styledIdx = idx;
                    base.current.styled = L.imageOverlay(styledUrl(e), styledBounds(display, e), { className: "base-map styled", interactive: false }).addTo(m);
                    base.current.styled.bringToBack();
                    setSvgReady((n) => n + 1);
                });
        }
        if (display.svgPath && !useTile) {
            loadSvgText(display.svgPath)
                .then((text) => {
                    if (cancelled) return;
                    // SVG показываем картинкой (<img>), а не встроенным в страницу: встроенный SVG
                    // Chrome не всегда перерисовывает после зума/ресайза, и метки «уезжают» с подложки.
                    const svg = new DOMParser().parseFromString(text, "image/svg+xml").documentElement as unknown as SVGSVGElement;
                    svg.removeAttribute("width");
                    svg.removeAttribute("height");
                    svg.setAttribute("preserveAspectRatio", "none");
                    base.current.svg = svg;
                    base.current.image = L.imageOverlay("", display.svgBounds ? toBounds(display.svgBounds) : bounds, { className: "base-map", interactive: false }).addTo(m);
                    base.current.image.bringToBack();
                    setSvgReady((n) => n + 1);
                })
                .catch(() => !cancelled && el.current?.classList.add("no-basemap"));
        }
        if (inside) {
            m.fitBounds(bounds, { paddingTopLeft: [12, 42], paddingBottomRight: [12, 46] });
            L.control.scale({ imperial: false, position: "bottomright", maxWidth: 92 }).addTo(m);
        } else m.fitBounds(bounds);
        for (const k of ["hazards", "labels", "extracts", "other", "raids", "player"] as const) layers.current[k] = L.layerGroup().addTo(m);
        detailLayer.current = L.layerGroup().addTo(m);
        setMapGen((n) => n + 1);
        const onZoom = () => setZoom(m.getZoom());
        m.on("zoomend", onZoom);
        onZoom();

        return () => {
            cancelled = true;
            if (base.current.url) URL.revokeObjectURL(base.current.url);
            m.stop();
            m.off();
            m.remove();
            lmap.current = undefined;
            base.current = {};
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [gameMap.key, useTile]);

    // ---- этажи ----
    useEffect(() => {
        const { svg, tile, image, styled, styledIdx } = base.current;
        const layer = level >= 0 ? levels[level] : undefined;
        if (svg && image) {
            const levelIds = new Set(display.layers.map((l) => l.svgLayer).filter(Boolean));
            for (const g of Array.from(svg.children)) {
                if (g.nodeName !== "g" || !g.id) continue;
                const el = g as SVGGElement;
                if (g.id === display.svgLayer) el.style.opacity = layer && !layer.show ? "0.2" : "";
                else if (levelIds.has(g.id)) el.style.display = layer?.svgLayer === g.id ? "" : "none";
            }
            const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml" }));
            image.setUrl(url);
            if (base.current.url) URL.revokeObjectURL(base.current.url);
            base.current.url = url;
        }
        if (tile && display.tilePath) tile.setUrl(layer?.tilePath ?? display.tilePath);
        if (styled && styledIdx) {
            const e = styledIdx[layer?.tilePath ?? display.tilePath!];
            styled.setOpacity(e ? 1 : 0);
            if (e) {
                if (tile) tile.setOpacity(0);
                styled.setUrl(styledUrl(e));
                styled.setBounds(styledBounds(display, e));
            } else if (layer?.tilePath && lmap.current) {
                if (tile) tile.setOpacity(1);
                else base.current.tile = L.tileLayer(layer.tilePath, {
                    tileSize: display.tileSize ?? 256, maxNativeZoom: display.maxZoom, maxZoom: Math.max(7, display.maxZoom),
                    bounds: toBounds(display.bounds),
                }).addTo(lmap.current).bringToBack();
            }
        }
    }, [level, svgReady, display, levels, useTile, revision]);

    // Подгружаем только видимую область. При потере сети под ней остаётся
    // локальный план. Дополнительный уровень детализации для экранов HiDPI.
    useEffect(() => {
        const m = lmap.current;
        setTileError(false);
        if (!m || !showHD || !floorUrl || !base.current.styled || !base.current.styledIdx?.[floorUrl]) return;
        const extra = (display.tileSize ?? 256) === 256 && window.devicePixelRatio > 1 ? 1 : 0;
        const tiles = L.tileLayer(floorUrl, {
            className: "indoor-tiles", pane: "overlayPane", zIndex: 2,
            tileSize: (display.tileSize ?? 256) / 2 ** extra, zoomOffset: extra,
            maxNativeZoom: display.maxZoom - extra, maxZoom: Math.max(7, display.maxZoom),
            minNativeZoom: display.minZoom - extra, keepBuffer: 1, updateWhenIdle: true,
            bounds: styledBounds(display, base.current.styledIdx[floorUrl], true), noWrap: true,
        });
        // За пределами корпуса остаются пустые тайлы с ответом 404.
        // На их месте всегда видна локальная схема.
        const loaded = () => {
            const images = tiles.getContainer()?.querySelectorAll<HTMLImageElement>("img.leaflet-tile");
            setTileError(!!images?.length && !Array.from(images).some(img => img.naturalWidth > 0));
        };
        tiles.on("load", loaded).addTo(m);
        return () => {
            tiles.off("load", loaded);
            tiles.remove();
        };
    }, [mapGen, svgReady, display, showHD, floorUrl]);

    // ---- метки: отдельные слои, каждый перерисовывается только при своих изменениях ----
    const lvl = (p: Vec3, top?: number, bottom?: number) => {
        if (inside && top === undefined && bottom === undefined) return floorIndex(display, p) === level ? "" : " off-level";
        return onLevel(p, activeExtents, top, bottom) ? "" : " off-level";
    };
    const onSelectRef = useRef(props.onSelectStop);
    onSelectRef.current = props.onSelectStop;
    const onTakeRef = useRef(props.onTakeTask);
    onTakeRef.current = props.onTakeTask;
    const onEmptyRef = useRef(props.onMarkEmpty);
    onEmptyRef.current = props.onMarkEmpty;
    const canEmpty = !!props.onMarkEmpty;
    /** Окно у места цели в рейде: «Здесь нет» — для целей с несколькими местами. */
    const emptyPopup = (m: L.Marker, stopId: string, point: Vec3, title: string, left: number) => {
        const box = document.createElement("div");
        box.className = "popup";
        const b = document.createElement("b");
        b.textContent = title;
        const d = document.createElement("div");
        d.className = "muted";
        d.textContent = left > 1 ? ui`Мест для проверки: ${left}` : ui("Последнее место");
        const btn = document.createElement("button");
        btn.textContent = ui("✗ Здесь нет");
        btn.title = ui("Предмета на этом месте нет — убрать его и перестроить маршрут");
        btn.onclick = () => {
            m.closePopup();
            onEmptyRef.current?.(stopId, point);
        };
        box.append(b, d, btn);
        m.bindPopup(box, { offset: [0, -8] });
        // подсказка при наведении закрыла бы окно с кнопкой
        m.on("popupopen", () => {
            m.closeTooltip();
            m.getTooltip()?.setOpacity(0);
        });
        m.on("popupclose", () => m.getTooltip()?.setOpacity(0.9));
    };

    // подписи районов: зависят только от «ступени» зума
    const labels = useMemo(() => floorLabels(display, floorUrl), [display, floorUrl]);
    const sizes = useMemo(() => [...new Set(labels.map((l) => l.size))].sort((a, b) => b - a), [labels]);
    // На узких палубах подписи отбираем по фактическому пересечению, а не по масштабу всей карты.
    const labelMin = display.key === "icebreaker" ? 0 : sizes[Math.min(Math.max(0, Math.floor(zoom - display.minZoom - 0.5)), sizes.length - 1)] ?? 0;
    useEffect(() => {
        const g = layers.current.labels;
        if (!g) return;
        g.clearLayers();
        if (!props.showLabels) return;
        // крупные подписи первыми: при наложении остаются они
        for (const l of [...labels].sort((a, b) => b.size - a.size)) {
            if (l.size < labelMin) continue;
            if (inside && display.key === "the-lab" && !labLabel(l, levels[level]?.name)) continue;
            L.marker(toLatLng(l), {
                icon: L.divIcon({
                    className: "map-label" + (l.size >= 60 ? " big" : ""),
                    html: `<span style="transform: rotate(${Number(l.rotation) || 0}deg)">${escapeHtml(labelRu(l.text))}</span>`,
                    iconSize: [0, 0],
                }),
                interactive: false,
                keyboard: false,
            }).addTo(g);
        }
    }, [props.showLabels, labels, labelMin, display, mapGen, inside, levels, level]);

    useEffect(() => {
        if (!props.showLabels) return;
        const frame = requestAnimationFrame(declutterLabels);
        return () => cancelAnimationFrame(frame);
    }, [props.showLabels, labels, labelMin, mapGen, inside, level, props.plan, props.selectedRaid,
        props.showExtracts, props.availableExtracts, props.section, props.straight, zoom]);

    /** Прячет подписи, которые налезают на уже показанные (порядок — по важности). */
    function declutterLabels() {
        const g = layers.current.labels;
        if (!g) return;
        const kept: DOMRect[] = [];
        const exits = new Set<string>();
        if (inside) {
            const pins = ".stop, .stop-alt, .extract, .indoor-exit, .detail-ev, .spawn-pin, .pit";
            el.current?.querySelectorAll(pins).forEach(pin => {
                kept.push(pin.getBoundingClientRect());
                if (pin.matches(".indoor-exit")) exits.add(pin.textContent ?? "");
            });
        }
        g.eachLayer((mk) => {
            const span = (mk as L.Marker).getElement()?.firstElementChild as HTMLElement | null;
            if (!span) return;
            span.style.visibility = "";
            const r = span.getBoundingClientRect();
            const hit = kept.some((k) => r.left < k.right + 4 && r.right > k.left - 4 && r.top < k.bottom + 2 && r.bottom > k.top - 2);
            if (hit || exits.has(span.textContent ?? "")) span.style.visibility = "hidden";
            else kept.push(r);
        });
    }
    useEffect(() => {
        const m = lmap.current;
        if (!m) return;
        const h = () => requestAnimationFrame(declutterLabels);
        m.on("zoomend", h);
        return () => {
            m.off("zoomend", h);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [mapGen]);

    // опасные зоны: килбоксы (мины, края карты) — чёткими блоками; зоны внутри карты — тепловой картой
    // классы зон помнят, к какой карте относятся: иначе сразу после переключения зоны прошлой
    // карты успевали нарисоваться (и закэшироваться) в координатах новой
    const [hzState, setHzState] = useState<{ map: GameMap; classes: HazardClasses } | null>(null);
    const hzClasses = hzState?.map === gameMap ? hzState.classes : null;
    useEffect(() => {
        let cancelled = false;
        (gameMap.display.svgPath ? loadSvgText(gameMap.display.svgPath) : Promise.resolve(null))
            .then((text) => classifyHazards(gameMap, text))
            .then((r) => !cancelled && setHzState({ map: gameMap, classes: r }))
            .catch(() => !cancelled && setHzState({ map: gameMap, classes: { killbox: gameMap.hazards.filter((h) => h.outline), heat: [] } }));
        return () => {
            cancelled = true;
        };
    }, [gameMap]);
    useEffect(() => {
        const g = layers.current.hazards;
        if (!g) return;
        g.clearLayers();
        if (!hzClasses) return;
        if (!props.showHazards) return;
        const ll = (o: [number, number][]) => o.map(([x, z]) => toLatLng({ x, z }));
        // На Терминале зоны обстрела перекрывают причалы и воду.
        if (gameMap.key !== "terminal") {
            // тепло: снайперские зоны внутри карты, обстрел, стационарное оружие
            const heat = heatmapFor(gameMap, hzClasses.heat);
            if (heat) L.imageOverlay(heat.url, heat.bounds, { className: "heatmap", interactive: false }).addTo(g);
            // невидимые контуры для подсказок над теплом
            const tipZone = (outline: [number, number][], text: string) =>
                L.polygon(ll(outline), { stroke: false, fillOpacity: 0, className: "heat-hit" }).bindTooltip(text, { sticky: true }).addTo(g);
            for (const a of gameMap.artillery) if (a.outline) tipZone(a.outline, ui("Зона миномётного обстрела (во время обстрела — укрыться)"));
            for (const h of hzClasses.heat) tipZone(h.outline!, ui("Работают снайперы-дикие: простреливается, проходить быстро"));
        }
        // килбоксы — чёткие блоки, маршрут через них не идёт
        for (const h of hzClasses.killbox) {
            const mine = h.type === "minefield";
            const pit = h.type === "pit";
            const tip = pit ? ui("Яма с шипами. Может быть открыта, маршрут идёт в обход.")
                : mine ? ui("Минное поле — не заходить")
                : h.type === "hazard" ? ui("Ловушка — проход закрыт") : ui("Килбокс: простреливается снайперами, проход закрыт");
            L.polygon(ll(h.outline!), { className: mine ? "minefield" : pit ? "killbox pit" : "killbox", weight: 2 })
                .bindTooltip(tip, { sticky: true })
                .addTo(g);
        }
        if (gameMap.key === "the-labyrinth") requestAnimationFrame(declutterLabels);
        ensureHatch(lmap.current);
        for (const s of gameMap.stationary) {
            L.marker(toLatLng(s.position), {
                icon: L.divIcon({ className: "stationary " + s.type + lvl(s.position), html: s.type === "ags" ? ui("АГС") : ui("У"), iconSize: [0, 0] }),
                keyboard: false,
            })
                .bindTooltip(s.type === "ags" ? ui("АГС-30 — станковый гранатомёт") : escapeHtml(s.name || ui("НСВ Утёс")) + ui(" — крупнокалиберный пулемёт"), { direction: "top" })
                .addTo(g);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [props.showHazards, gameMap, hzClasses, activeExtents, mapGen]);

    // выходы и переходы
    const sel = props.selectedRaid;
    const chosenExtract = sel !== null ? props.plan.raids[sel]?.extract?.name : undefined;
    useEffect(() => {
        const g = layers.current.extracts;
        if (!g) return;
        g.clearLayers();
        if (!props.showExtracts) return;
        for (const e of gameMap.extracts) {
            if (e.faction === "scav" || (inside && lvl(e.position))) continue;
            const chosen = chosenExtract === e.name;
            const off = props.availableExtracts && !props.availableExtracts.has(e.name);
            const cond = e.paid ? ui(" · платный") : e.needsSwitch ? ui(" · нужен рубильник") : "";
            const marker = L.marker(toLatLng(e.position), {
                icon: L.divIcon({
                    className: "extract" + (chosen ? " chosen" : "") + (off ? " unavailable" : "") + lvl(e.position),
                    html: exitSvg,
                    iconSize: chosen ? [28, 28] : [24, 24],
                }),
                keyboard: false,
                zIndexOffset: chosen ? 900 : 0,
            })
                .bindTooltip(ui`Выход: ${escapeHtml(pointName(e))}${e.faction === "shared" ? ui(" (общий)") : ""}${cond}${off ? ui(" — недоступен в этом рейде") : ""}`, { direction: "top" })
                .addTo(g);
            if (inside && !off && !lvl(e.position) && (!props.plan.raids.length || chosen || zoom >= 4)) {
                marker.unbindTooltip().bindTooltip(escapeHtml(pointName(e) + cond), {
                    permanent: true, className: "indoor-exit",
                    direction: gameMap.key === "the-labyrinth" ? (e.paid ? "bottom" : "top") : "auto",
                    offset: gameMap.key === "the-labyrinth" ? [0, e.paid ? 14 : -14] : [14, 0],
                });
            }
        }
        for (const t of gameMap.transits) {
            L.marker(toLatLng(t.position), {
                icon: L.divIcon({ className: "transit" + lvl(t.position), html: "⇄", iconSize: [18, 18] }),
                keyboard: false,
            })
                .bindTooltip(escapeHtml(pointName(t)), { direction: "top" })
                .addTo(g);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [props.showExtracts, props.availableExtracts, chosenExtract, gameMap, activeExtents, mapGen, inside, props.plan.raids.length, zoom]);

    // невзятые квесты
    useEffect(() => {
        const g = layers.current.other;
        if (!g) return;
        g.clearLayers();
        if (!props.showOther) return;
        for (const task of props.otherTasks) {
            for (const o of task.objectives) {
                for (const pt of objectivePoints(o, gameMap.key)) {
                    const popup = document.createElement("div");
                    popup.className = "popup";
                    const b = document.createElement("b");
                    b.textContent = task.name;
                    const d = document.createElement("div");
                    d.className = "muted";
                    d.textContent = o.text;
                    const btn = document.createElement("button");
                    btn.textContent = ui("Взять квест");
                    btn.onclick = () => onTakeRef.current(task.id);
                    popup.append(b, d, btn);
                    L.circleMarker(toLatLng(pt.position), {
                        radius: pt.kind === "item" ? 3.5 : 5,
                        className: "other-point" + lvl(pt.position, pt.top, pt.bottom),
                    })
                        .bindPopup(popup)
                        .addTo(g);
                }
            }
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [props.showOther, props.otherTasks, gameMap.key, activeExtents, mapGen]);

    // рейды: неактивные — бледно, выбранный — ярко
    const faintRoutes = !!props.detail;
    useEffect(() => {
        const g = layers.current.raids;
        if (!g) return;
        g.clearLayers();
        const raidOf = (i: number) => props.plan.raids[i];
        const order = props.plan.raids.map((r) => r.index).sort((a, b) => (a === sel ? 1 : b === sel ? -1 : 0));
        for (const ri of order) {
            const raid = raidOf(ri);
            const dim = sel !== null && ri !== sel ? " dim" : "";
            const faint = faintRoutes ? " faint" : "";
            const color = raid.color;
            // все места одной цели — одна группа: пунктир от основной метки к каждому запасному месту
            // и общая подсветка при наведении на любую из меток
            const groups = new Map<string, (L.Marker | L.Polyline)[]>();
            const join = (id: string, l: L.Marker | L.Polyline) => groups.set(id, [...(groups.get(id) ?? []), l]);
            raid.steps.forEach((st, si) => {
                const total = st.stop.points.length;
                st.stop.points.forEach((pt, pi) => {
                    const off = lvl(pt.position, pt.top, pt.bottom);
                    if (inside && off && !props.straight) return;
                    if (pt.outline) {
                        L.polygon(pt.outline.map(([x, z]) => toLatLng({ x, z })), { color, weight: 1.5, fillOpacity: 0.15, className: "zone" + off + dim, interactive: false }).addTo(g);
                    }
                    if (pt.position === st.point) return;
                    // другие места, где может быть цель (точки появления предмета, запасные зоны): маршрут ведёт
                    // к ближайшему, но подойдёт любое
                    const done = props.doneStops.has(st.stop.id);
                    if (!inside || props.straight) {
                        const link = L.polyline([toLatLng(st.point), toLatLng(pt.position)], { color, className: "alt-link" + dim + (done ? " done" : ""), interactive: false }).addTo(g);
                        join(st.stop.id, link);
                    }
                    const m = L.marker(toLatLng(pt.position), {
                        icon: L.divIcon({ className: "stop-alt" + (st.stop.task.chapter ? " story-pin" : "") + dim + (done ? " done" : "") + off, html: `<span style="--rc:${color}">${ri + 1}.${si + 1}</span>`, iconSize: [22, 16] }),
                        zIndexOffset: dim ? -100 : 500,
                    });
                    m.bindTooltip(
                        ui`<b>${escapeHtml(st.stop.task.name)}</b><br>${escapeHtml(st.stop.objective.text)}<br><span class="muted">Возможное место ${pi + 1} из ${total} — маршрут ведёт к ближайшему${pt.approx ? ui("<br>приблизительное место по данным сообщества") : ""}</span>`,
                        { direction: "top", offset: [0, -8] },
                    );
                    m.on("click", () => onSelectRef.current(st.stop.id, ri));
                    if (canEmpty && !done) emptyPopup(m, st.stop.id, pt.position, st.stop.task.name, total);
                    m.addTo(g);
                    join(st.stop.id, m);
                });
            });
            if (inside && !props.straight) {
                for (const section of raid.sections ?? []) {
                    if (section.floor !== level) continue;
                    const line = section.points.map(([x, z]) => toLatLng({ x, z }));
                    if (line.length > 1) L.polyline(line, { color, className: "route-line real" + dim + faint, interactive: false }).addTo(g);
                    if (!dim && !props.section) stairMarker(g, section);
                }
            } else if (raid.legs?.length) {
                const lines = raid.legs.map((leg) => leg.map(([x, z]) => toLatLng({ x, z })));
                L.polyline(lines, { color, className: "route-line real" + dim + faint, interactive: false }).addTo(g);
            } else {
                const line: L.LatLngTuple[] = [];
                if (raid.spawn) line.push(toLatLng(raid.spawn));
                raid.steps.forEach((s) => line.push(toLatLng(s.point)));
                if (raid.extract) line.push(toLatLng(raid.extract.position));
                if (line.length > 1) L.polyline(line, { color, className: "route-line" + dim + faint, interactive: false }).addTo(g);
            }
            if (raid.spawn && !dim && (!inside || !lvl(raid.spawn))) {
                L.marker(toLatLng(raid.spawn), { icon: L.divIcon({ className: "spawn-pin", html: "S", iconSize: [18, 18] }) })
                    .bindTooltip(raid.startHere ? ui("Старт маршрута — твоя позиция (по скриншоту)") : raid.spawnKnown ? ui("Точка спавна (по скриншоту)") : ui("Вероятный спавн (ближайший к первой точке)"))
                    .addTo(g);
            }
            raid.steps.forEach((s, i) => {
                const pt = s.stop.points.find((p) => p.position === s.point);
                if (inside && !props.straight && lvl(s.point, pt?.top, pt?.bottom)) return;
                const done = props.doneStops.has(s.stop.id);
                const target = props.targetStop === s.stop.id;
                const shared = s.stop.players.length > 1;
                const cls = "stop" + (s.stop.task.chapter ? " story-pin" : "") + dim + (done ? " done" : "") + (target ? " target" : "") + (shared ? " shared" : "") + lvl(s.point, pt?.top, pt?.bottom);
                const label = `${ri + 1}.${i + 1}`; // всегда «рейд.точка» — так же, как в карточках квестов
                const who = s.stop.players.map((p) => `<i style="background:${safeColor(p.color)}"></i>`).join("");
                const places = s.stop.points.length;
                // число мест, где может быть цель, — значком на основной метке
                const many = places > 1 ? `<b class="places" style="--rc:${color}">${places}</b>` : "";
                const m = L.marker(toLatLng(s.point), {
                    icon: L.divIcon({ className: cls, html: `<span style="--rc:${color}">${done ? "✓" : label}</span>${many}<em>${who}</em>`, iconSize: [26, 26] }),
                    zIndexOffset: dim ? 0 : 1000,
                });
                if (pt?.landmark) {
                    L.circleMarker(toLatLng(pt.landmark), {
                        radius: 5, color: "#ffda86", weight: 2, fillColor: "#201b10", fillOpacity: 0.85,
                    }).bindTooltip(ui("Ориентир цели · ") + escapeHtml(s.stop.objective.text)).addTo(g);
                }
                const destination = floorIndex(display, s.point);
                const floorName = destination === -1 && display.key === "the-lab" ? ui("1 этаж") : decks.find(d => d.id === destination)?.name;
                const where = (pt?.landmark ? ui("<br>Точка подхода. Цель отмечена кружком.") : "") + (inside && floorName ? `<br><b>${escapeHtml(floorName)}</b>` : "") +
                    (places > 1 ? ui`<br><span class="muted">Одно из ${places} возможных мест, ближайшее по маршруту</span>` : "") +
                    (pt?.approx ? ui`<br><span class="muted">приблизительное место по данным сообщества</span>` : "");
                m.bindTooltip(`<b>${escapeHtml(s.stop.task.name)}</b><br>${escapeHtml(s.stop.objective.text)}${where}`, { direction: "top", offset: [0, -12] });
                m.on("click", () => onSelectRef.current(s.stop.id, ri));
                if (canEmpty && !done && places > 1) emptyPopup(m, s.stop.id, s.point, s.stop.task.name, places);
                m.addTo(g);
                if (places > 1) join(s.stop.id, m);
            });
            for (const list of groups.values()) {
                const hl = (on: boolean) => list.forEach((l) => l.getElement()?.classList.toggle("alt-hl", on));
                for (const l of list) if (l instanceof L.Marker) l.on("mouseover", () => hl(true)).on("mouseout", () => hl(false));
            }
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [props.plan, sel, props.doneStops, props.targetStop, faintRoutes, activeExtents, mapGen, canEmpty, level, props.straight, !!props.section]);

    // ---- игрок ----
    // Без зависимости от зума: раньше слежение дёргало карту обратно после каждого приближения.
    useEffect(() => {
        const g = layers.current.player;
        const m = lmap.current;
        if (!g || !m) return;
        g.clearLayers();
        const fix = props.fix;
        if (!fix) return;
        // след прогона симулятора — под линией пути, чтобы было видно, куда реально водили игрока
        if (props.simTrail && props.simTrail.length > 1) {
            L.polyline(props.simTrail.map((p) => toLatLng(p)), { className: "sim-line", interactive: false }).addTo(g);
        }
        if (inside && floorIndex(display, fix.position) !== level) return;
        if (props.section?.floor === level) stairMarker(g, props.section);
        if (props.guide && props.guide.length > 1) {
            L.polyline(props.guide.map(([x, z]) => toLatLng({ x, z })), { className: "guide-line", interactive: false }).addTo(g);
        }
        // Экранный угол взгляда: проецируем точку чуть впереди игрока (поворот карты от зума не зависит).
        let angle = 0;
        if (fix.forward) {
            const a = m.latLngToLayerPoint(toLatLng(fix.position));
            const b = m.latLngToLayerPoint(toLatLng({ x: fix.position.x + fix.forward.x * 10, z: fix.position.z + fix.forward.z * 10 }));
            angle = (Math.atan2(b.x - a.x, -(b.y - a.y)) * 180) / Math.PI;
        }
        const settable = !!props.onPlace;
        const mk = L.marker(toLatLng(fix.position), {
            icon: L.divIcon({
                className: "player-pin" + (fix.forward ? "" : " no-dir") + (props.sim ? " sim" : "") + (settable ? " settable" : ""),
                html: `<div style="transform: rotate(${angle}deg)"><svg viewBox="-20 -20 40 40" width="40" height="40"><path class="cone" d="M0 0 L-11 -18 A21 21 0 0 1 11 -18 Z"/><circle r="6"/></svg></div>`,
                iconSize: [40, 40],
            }),
            zIndexOffset: 2000,
            interactive: settable,
            draggable: settable,
        }).addTo(g);
        // во время перетаскивания маркер ведёт сам Leaflet: в состояние пишем только в конце,
        // иначе перерисовка слоя обрывает перетаскивание
        if (settable) mk.on("dragend", () => props.onPlace?.(fromLatLng(mk.getLatLng())));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [props.fix, level, props.section, props.guide, props.simTrail, props.sim, mapGen]);

    // ---- симулятор: клик по карте ставит позицию игрока ----
    useEffect(() => {
        const m = lmap.current;
        const put = props.onPlace;
        if (!m || !put) return;
        const onClick = (e: L.LeafletMouseEvent) => put(fromLatLng(e.latlng));
        m.on("click", onClick);
        return () => {
            m.off("click", onClick);
        };
    }, [props.onPlace, mapGen]);

    // слежение — только когда пришла новая позиция
    useEffect(() => {
        const m = lmap.current;
        const fix = props.fix;
        if (!m || !fix || !props.follow) return;
        // позиция с другой карты (старый скриншот) — не уводим вид за край
        if (!toBounds(display.bounds).pad(0.1).contains(toLatLng(fix.position))) return;
        if (inside) setLevel(floorIndex(display, fix.position));
        m.setView(toLatLng(fix.position), Math.max(m.getZoom(), display.minZoom + 2), { animate: true });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [props.fix?.time, props.follow]);

    // ---- подробный маршрут ----
    const currentSvgLayer = level >= 0 ? levels[level]?.svgLayer ?? null : null;
    useEffect(() => {
        // При слежении остаёмся на этаже игрока, в плане показываем цель.
        const r = props.detail;
        if (!r) return;
        const layer = props.follow ? r.segments[0]?.svgLayer : r.targetLayer.svgLayer;
        const idx = layer ? levels.findIndex((l) => l.svgLayer === layer) : -1;
        setLevel(idx);
        // приближаемся к участку у цели (подробная часть + последние метры подхода)
        const pts = [...r.approach.slice(-2), ...r.segments.flatMap((s) => s.points)];
        const inMap = toBounds(display.bounds).pad(0.2);
        if (pts.length && lmap.current && !props.follow && pts.every(([x, z]) => inMap.contains(toLatLng({ x, z })))) {
            lmap.current.flyToBounds(L.latLngBounds(pts.map(([x, z]) => toLatLng({ x, z }))).pad(0.25), { maxZoom: display.maxZoom + 1, duration: 0.6 });
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [props.detail]);
    useEffect(() => {
        const g = detailLayer.current;
        if (!g) return;
        g.clearLayers();
        const r = props.detail;
        if (!r) return;
        const ll = (pts: [number, number][]) => pts.map(([x, z]) => toLatLng({ x, z }));
        if (r.approach.length > 1) L.polyline(ll(r.approach), { className: "detail-line" + (currentSvgLayer ? " other" : ""), interactive: false }).addTo(g);
        for (const sg of r.segments) {
            const here = sg.svgLayer === currentSvgLayer;
            if (!here && props.follow) continue;
            L.polyline(ll(sg.points), { className: "detail-line" + (here ? "" : " other"), interactive: false })
                .bindTooltip(escapeHtml(layerRu(sg.layerName)), { sticky: true })
                .addTo(g);
        }
        for (const e of r.events) {
            if (props.follow && e.layerName !== r.segments[0]?.layerName) continue;
            const isStair = e.kind === "up" || e.kind === "down";
            const html = e.kind === "door-in" ? ui("ВХОД") : e.kind === "door-out" ? ui("ВЫХОД") : `${e.kind === "up" ? "▲" : "▼"} ${layerRu(e.toLayerName ?? "")}`;
            L.marker(toLatLng(e), {
                icon: L.divIcon({ className: "detail-ev" + (isStair ? " stair" : " door"), html, iconSize: [0, 0] }),
                zIndexOffset: 1500,
            })
                .bindTooltip(isStair ? ui`Лестница: ${escapeHtml(layerRu(e.layerName))} → ${escapeHtml(layerRu(e.toLayerName ?? ""))}` : e.kind === "door-in" ? ui("Вход в здание") : ui("Выход на улицу"))
                .addTo(g);
        }
    }, [props.detail, props.follow, currentSvgLayer, gameMap.key, useTile]);

    const edit = props.focus?.mapKey === gameMap.key ? props.focus.edit : undefined;
    const draft = useRef<Vec3 | undefined>(undefined);
    useEffect(() => {
        const m = lmap.current;
        const pos = props.focus?.position;
        if (!m || !edit || !pos) return;
        draft.current = pos;
        const marker = L.marker(toLatLng(pos), {
            icon: L.divIcon({className:"story-drag",html:"◆",iconSize:[32,32]}),
            draggable:true, zIndexOffset:3000,
        }).addTo(m);
        marker.on("dragend", () => { draft.current = {...fromLatLng(marker.getLatLng()),y:pos.y}; });
        return () => { marker.remove(); };
    }, [edit, props.focus, mapGen]);

    // ---- фокус ----
    // только по новому выбору (seq) и только на своей карте: раньше смена карты (и её зума)
    // повторно запускала перелёт к точке прошлой карты — на новой там пусто
    const focusSeq = useRef(0);
    useEffect(() => {
        const f = props.focus;
        if (!f || !lmap.current || f.seq === focusSeq.current || f.mapKey !== gameMap.key) return;
        focusSeq.current = f.seq;
        if (inside) setLevel(floorIndex(display, f.position));
        else if (f.edit) setLevel(levels.findIndex(l => l.extents && onLevel(f.position,l.extents)));
        lmap.current.flyTo(toLatLng(f.position), Math.max(lmap.current.getZoom(), display.maxZoom - 1), { duration: 0.6 });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [props.focus, gameMap.key]);

    return (
        <div className={inside ? "map-wrap indoor-map" : "map-wrap"}>
            <div ref={el} className="leaflet-host" key={gameMap.key + style} />
            {edit && <div className="story-correct">
                <strong>{ui("Перетащите ромб на нужное место")}</strong>
                <button onClick={() => {
                    if (!draft.current) return;
                    const range = levels[level]?.extents?.[0]?.height;
                    const y = range ? Math.max(range[0]+.05,Math.min(range[1]-.05,draft.current.y)) :
                        display.key === "icebreaker" ? 19.2 : inside ? 0 : draft.current.y;
                    props.onCorrect(edit,{...draft.current,y});
                }}>{ui("Сохранить")}</button>
                <button onClick={()=>props.onCorrect(edit)}>{ui("Исходная точка")}</button>
                <button onClick={()=>props.onCorrect("")}>{ui("Закрыть")}</button>
            </div>}
            {inside && <div className="indoor-panel">
                <div className="indoor-title">{gameMap.name}</div>
                {display.key === "icebreaker" ? <div className="deck">
                    <button title={ui("Палубой ниже")} disabled={deck <= 0} onClick={() => selectDeck(decks[deck - 1].id)}>↓</button>
                    <select aria-label={ui("Палуба")} value={level} onChange={e => selectDeck(Number(e.target.value))}>
                        {decks.map((d, i) => <option key={d.id} value={d.id}>{String(i).padStart(2, "0")} · {d.name}{taskFloors.has(d.id) ? ui(" · цель") : ""}</option>)}
                    </select>
                    <button title={ui("Палубой выше")} disabled={deck < 0 || deck >= decks.length - 1} onClick={() => selectDeck(decks[deck + 1].id)}>↑</button>
                </div> : levels.length ? <div className="deck">
                    {[...decks, { id: -1, name: ui("1 этаж"), y: 0 }].sort((a, b) => a.y - b.y).map(d =>
                        <button key={d.id} aria-pressed={level === d.id} onClick={() => setLevel(d.id)}>{d.name}</button>)}
                </div> : null}
                <div className="deck">
                    <select aria-label={ui("Детализация карты")} className="detail-mode" value={detailMode}
                        onChange={e => setDetailMode(e.target.value as typeof detailMode)}
                        title={ui("SVG Sherpa доступна без сети. В режиме «Авто» при приближении загружаются тайлы Tarkov.dev.")}>
                        <option value="auto">{ui("Авто")}{showHD ? " · HD" : ""}</option>
                        <option value="plan">SVG Sherpa</option>
                        <option value="hd">HD</option>
                    </select>
                    {editable?.box && editable.plan && <button onClick={() => setEditor({
                        entry: editable,
                        title: [gameMap.name, decks[deck]?.name ?? (levels.length ? ui("1 этаж") : "")].filter(Boolean).join(" · "),
                    })}>{ui("Редактор")}</button>}
                    {editor && <MapEditor {...editor} close={saved => {
                        if (saved) setDetailMode("plan");
                        setEditor(null);
                    }} />}
                </div>
                {tileError && <span className="tile-note">{ui("HD недоступна. Показана локальная схема.")}</span>}
            </div>}
            {levels.length > 0 && !inside && (
                <div className="levels">
                    <button className={level === -1 ? "on" : ""} onClick={() => setLevel(-1)}>
                        {ui("Основной")}
                    </button>
                    {levels.map((l, i) => (
                        <button key={l.name} className={level === i ? "on" : ""} onClick={() => setLevel(i)}>
                            {ui(LEVEL_RU[l.name] ?? l.name)}
                        </button>
                    ))}
                </div>
            )}
            {hasBoth && (
                <div className="styles">
                    <button className={style === "svg" ? "on" : ""} onClick={() => setStyle("svg")}>{ui("Схема")}</button>
                    <button className={style === "tile" ? "on" : ""} onClick={() => setStyle("tile")}>{ui("Спутник")}</button>
                </div>
            )}
            <div className="map-credit">
                {inside && !showHD ? "SHERPA · SVG" : (
                    <>{ui("Карта")} {display.author ? <a href={display.authorLink} target="_blank" rel="noreferrer">{display.author}</a> : "tarkov.dev"} {ui("· данные tarkov.dev")}</>
                )}
            </div>
        </div>
    );
}

/** Штриховка минных полей: узор в SVG-слое Leaflet (один раз на карту). */
function ensureHatch(m: L.Map | undefined) {
    const svg = m?.getPanes().overlayPane.querySelector("svg");
    if (!svg || svg.querySelector("#sherpa-hatch")) return;
    const NS = "http://www.w3.org/2000/svg";
    const defs = svg.querySelector("defs") ?? svg.insertBefore(document.createElementNS(NS, "defs"), svg.firstChild);
    const p = document.createElementNS(NS, "pattern");
    p.setAttribute("id", "sherpa-hatch");
    p.setAttribute("patternUnits", "userSpaceOnUse");
    p.setAttribute("width", "8");
    p.setAttribute("height", "8");
    p.setAttribute("patternTransform", "rotate(45)");
    const bg = document.createElementNS(NS, "rect");
    bg.setAttribute("width", "8");
    bg.setAttribute("height", "8");
    bg.setAttribute("fill", "rgba(255,60,40,0.18)");
    const line = document.createElementNS(NS, "rect");
    line.setAttribute("width", "3");
    line.setAttribute("height", "8");
    line.setAttribute("fill", "rgba(255,60,40,0.7)");
    p.append(bg, line);
    defs.appendChild(p);
}

function escapeHtml(s: string) {
    return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
