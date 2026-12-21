// Обновляет карты, которые входят в сборку. Для обычной сборки запуск не нужен.

import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { getJson, translator, JSON_BASE, LANG } from "./sync-data.mjs";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "assets", "maps");
const MAP_CONFIG_URL = "https://raw.githubusercontent.com/the-hideout/tarkov-dev/main/src/data/maps.json";
/** Свежие карты — на assets.tarkov.dev (как на самом сайте); GitHub — запасной вариант. */
const SVG_BASES = ["https://assets.tarkov.dev/maps/svg", "https://raw.githubusercontent.com/the-hideout/tarkov-dev-svg-maps/main"];

const round = (n) => Math.round(n * 100) / 100;
const pos = (p) => (p ? { x: round(p.x), y: round(p.y), z: round(p.z) } : undefined);
const outline = (o) => (o?.length ? o.map((p) => [round(p.x), round(p.z)]) : undefined);

// ---------- конфигурация отображения карт (из исходников tarkov.dev) ----------

async function loadMapConfigs() {
    const groups = await getJson(MAP_CONFIG_URL);
    const svgFiles = new Set();
    const configs = [];
    for (const g of groups) {
        const m = g.maps.find((x) => x.projection === "interactive");
        if (!m) continue;
        let svgPath;
        if (m.svgPath) {
            const file = m.svgPath.split("/").pop();
            svgFiles.add(file);
            svgPath = `maps/svg/${file}`;
        }
        configs.push({
            key: m.key,
            altMaps: m.altMaps ?? [],
            transform: m.transform,
            coordinateRotation: m.coordinateRotation ?? 0,
            bounds: m.bounds,
            svgBounds: m.svgBounds,
            svgPath,
            svgLayer: m.svgLayer,
            tilePath: m.tilePath,
            tileSize: m.tileSize,
            minZoom: m.minZoom,
            maxZoom: m.maxZoom,
            heightRange: m.heightRange,
            layers: (m.layers ?? []).map((l) => ({
                name: l.name,
                svgLayer: l.svgLayer,
                tilePath: l.tilePath,
                show: !!l.show,
                extents: l.extents,
            })),
            labels: (m.labels ?? []).map((l) => ({
                x: l.position[0],
                z: l.position[1],
                text: l.text,
                top: l.top,
                bottom: l.bottom,
                rotation: l.rotation ?? 0,
                size: l.size ?? 100,
            })),
            author: m.author,
            authorLink: m.authorLink,
        });
    }
    return { configs, svgFiles: [...svgFiles] };
}

async function downloadSvgs(files) {
    const outSvg = join(OUT, "svg");
    await mkdir(outSvg, { recursive: true });
    for (const file of files) {
        let text = null;
        let from = "";
        for (const base of SVG_BASES) {
            try {
                const response = await fetch(`${base}/${file}`);
                if (!response.ok) continue;
                const t = await response.text();
                if (t.includes("<svg")) {
                    text = t;
                    from = base.includes("assets") ? "tarkov.dev" : "GitHub";
                    break;
                }
            } catch {
                /* следующий источник */
            }
        }
        if (!text) throw new Error(`Не удалось скачать карту ${file}`);
        await writeFile(join(outSvg, file), text);
        console.log(`  карта ${file} — ${from}`);
    }
}

// ---------- сборка пакета для режима ----------

async function buildMode(mode, mapConfigs) {
    const get = (name) => getJson(`${JSON_BASE}/${mode}/${name}`);
    console.log(`[${mode}] скачиваю данные карт…`);
    const [maps, mapsRu, mapsEn, items, itemsRu, itemsEn, traders, tradersRu, tradersEn] =
        await Promise.all([
            get("maps"), get(`maps_${LANG}`), get("maps_en"),
            get("items"), get(`items_${LANG}`), get("items_en"),
            get("traders"), get(`traders_${LANG}`), get("traders_en"),
        ]);

    const mt = translator(mapsRu.data, mapsEn.data);
    const mtEn = translator(mapsEn.data);
    const it = translator(itemsRu.data, itemsEn.data);
    const trt = translator(tradersRu.data, tradersEn.data);

    const usedItems = new Set();
    const useItem = (id) => {
        if (id) usedItems.add(id);
        return id;
    };

    // --- карты ---
    const rawMaps = Object.values(maps.data.maps);
    const outMaps = [];
    for (const cfg of mapConfigs) {
        const ids = [cfg.key, ...cfg.altMaps]
            .map((n) => rawMaps.find((m) => m.normalizedName === n))
            .filter(Boolean);
        const main = ids[0];
        if (!main) continue;
        outMaps.push({
            key: cfg.key,
            ids: ids.map((m) => m.id),
            name: mt(main.name),
            variants: ids.map((m) => ({ id: m.id, key: m.normalizedName, nameId: m.nameId, name: mt(m.name) })),
            wiki: main.wiki,
            raidDuration: main.raidDuration,
            players: main.players,
            minPlayerLevel: main.minPlayerLevel,
            bosses: [...new Set((main.bosses ?? []).map((b) => mt(b.mob)))],
            display: cfg,
            extracts: (main.extracts ?? []).map((e) => ({
                name: mt(e.name),
                // английское имя — чтобы узнавать выход в списке выходов английской версии игры
                nameEn: mtEn(e.name) !== mt(e.name) ? mtEn(e.name) : undefined,
                faction: e.faction,
                position: pos(e.position),
                outline: outline(e.outline),
                top: e.top,
                bottom: e.bottom,
                // платный выход (предмет и количество) и выход, которому нужен рубильник
                paid: e.transferItem?.item ? { item: useItem(e.transferItem.item), count: e.transferItem.count } : undefined,
                needsSwitch: e.switch === true || undefined,
            })),
            hazards: (main.hazards ?? []).map((h) => ({
                type: h.hazardType,
                name: mt(h.name),
                position: pos(h.position),
                outline: outline(h.outline),
                top: h.top != null ? round(h.top) : undefined,
                bottom: h.bottom != null ? round(h.bottom) : undefined,
            })),
            stationary: (main.stationaryWeapons ?? []).map((w) => {
                const def = maps.data.stationaryWeapons?.[w.stationaryWeapon];
                const nn = def?.normalizedName ?? "";
                return { type: nn.includes("ags") ? "ags" : nn.includes("utyos") || nn.includes("nsv") ? "utes" : "mg", name: mt(def?.shortName ?? def?.name ?? ""), position: pos(w.position) };
            }),
            artillery: (main.artillery?.zones ?? []).map((z) => ({ position: pos(z.position), outline: outline(z.outline) })),
            transits: (main.transits ?? []).map((t) => ({
                name: mt(t.description),
                position: pos(t.position),
                outline: outline(t.outline),
            })),
            spawns: (main.spawns ?? [])
                .filter((s) => s.sides.includes("pmc") && s.categories.includes("player"))
                .map((s) => ({ zone: s.zoneName, position: pos(s.position) })),
        });
    }
    // --- предметы, которые нужны для платных выходов ---
    const outItems = {};
    for (const id of usedItems) {
        const i = items.data.items[id];
        if (!i) continue;
        outItems[id] = {
            name: it(i.name),
            short: it(i.shortName),
            icon: i.iconLink,
            image: i.gridImageLink ?? i.iconLink,
            wiki: i.wikiLink,
            link: i.link,
        };
    }
    const outTraders = Object.fromEntries(
        Object.values(traders.data).map((t) => [t.id, { name: trt(t.name), key: t.normalizedName, image: t.imageLink ?? t.image4xLink }]),
    );

    const bundle = {
        mode,
        lang: LANG,
        generatedAt: new Date().toISOString(),
        source: "tarkov.dev (json.tarkov.dev), карты — tarkov-dev-svg-maps (CC BY-NC-SA 4.0)",
        maps: outMaps,
        items: outItems,
        traders: outTraders,
    };
    await writeFile(join(OUT, `${mode}.json`), JSON.stringify(bundle));
    console.log(`[${mode}] карт: ${outMaps.length}, предметов для выходов: ${Object.keys(outItems).length}`);
}

const { configs, svgFiles } = await loadMapConfigs();
await downloadSvgs(svgFiles);
for (const mode of ["regular", "pve"]) await buildMode(mode, configs);
