// Обновляет цены в public/data/*-market.json или в профиле приложения.

import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const JSON_BASE = "https://json.tarkov.dev";
export const LANG = "ru";

export async function getJson(url, doFetch = fetch) {
    for (let attempt = 1; ; attempt++) {
        try {
            const res = await doFetch(url, { headers: { Accept: "application/json" } });
            if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
            return await res.json();
        } catch (e) {
            if (attempt >= 3) throw new Error(`Не удалось скачать ${url}: ${e.message}`);
            await new Promise((r) => setTimeout(r, 1500 * attempt));
        }
    }
}

/** Перевод строки: сначала ru, затем en, затем сам ключ. */
export function translator(...dicts) {
    return (key) => {
        if (key == null) return key;
        for (const d of dicts) if (d && d[key] != null) return d[key];
        return key;
    };
}

/**
 * Компактные цены: [id, имя, короткое, иконка, ширина, высота, базовая цена, последняя низкая,
 * средняя за 24ч, мин 24ч, макс 24ч, изменение за 48ч %, лотов, id торговца, цена торговца ₽, запрещён на барахолке,
 * английское имя, английское короткое] — английские нужны, чтобы узнавать предметы в игре на английском.
 */
export function buildMarket(data, tr, en = tr) {
    const rows = [];
    for (const i of Object.values(data.items)) {
        if (i.types?.includes("preset")) continue;
        let best = null;
        for (const s of i.sellToTrader ?? []) if (!best || s.priceRUB > best.priceRUB) best = s;
        rows.push([
            i.id, tr(i.name), tr(i.shortName), i.iconLink ?? null, i.width, i.height, i.basePrice ?? 0,
            i.lastLowPrice ?? null, i.avg24hPrice ?? null, i.low24hPrice ?? null, i.high24hPrice ?? null,
            i.changeLast48hPercent ?? null, i.lastOfferCount ?? null, best?.trader ?? null, best?.priceRUB ?? null,
            i.types?.includes("noFlea") ? 1 : 0,
            en(i.name), en(i.shortName),
        ]);
    }
    const fm = data.fleaMarket ?? {};
    return {
        fleaMarket: { minPlayerLevel: fm.minPlayerLevel, offerFeeRate: fm.sellOfferFeeRate ?? 0.03, requirementFeeRate: fm.sellRequirementFeeRate ?? 0.03 },
        items: rows,
    };
}

export async function syncData({
    outData = fileURLToPath(new URL("../public/data", import.meta.url)),
    modes,
    fetch: doFetch = fetch,
    log = console.log,
} = {}) {
    await mkdir(outData, { recursive: true });
    for (const mode of modes?.length ? modes : ["regular", "pve"]) {
        const get = (name) => getJson(`${JSON_BASE}/${mode}/${name}`, doFetch);
        const [items, ru, en] = await Promise.all([get("items"), get(`items_${LANG}`), get("items_en")]);
        const market = buildMarket(items.data, translator(ru.data, en.data), translator(en.data));
        await writeFile(join(outData, `${mode}-market.json`), JSON.stringify({ mode, generatedAt: new Date().toISOString(), ...market }));
        log(`[${mode}] цены: ${market.items.length} предметов`);
    }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const modes = process.argv.slice(2).filter((mode) => mode === "regular" || mode === "pve");
    await syncData({ modes });
}
