import { campaignZones, campaignText, campaignNeeds } from "./campaign";
import routingUrl from "../../data/quest-routing.json?url";
import regularMapsUrl from "../../assets/maps/regular.json?url";
import pveMapsUrl from "../../assets/maps/pve.json?url";
import type { Bundle, GameMode, Item, Objective, StoryStep, Task } from "../types";
import { mentionedStoryMaps, optionalStoryPrefix, storyAction } from "./storySteps";

interface QuestStep {
    maps?: string[];
    draft?: boolean;
    needs?: string;
    uid: string;
    bsgCondId?: string;
    text: string;
    text_l10n?: { ru?: string };
    optional?: boolean;
    altGroup?: string;
    showIf?: unknown[];
    conditional?: boolean;
    items?: { item: string; amount?: number; fir?: boolean; type?: string }[];
    options?: { uid: string; text: string; text_l10n?: { ru?: string } }[];
}

export interface QuestEntry {
    uid: string;
    bsgId: string;
    bsgIds?: string[];
    active: boolean;
    name: string;
    name_l10n?: { ru?: string };
    type?: string;
    trader?: string | null;
    locations?: string[];
    markerMaps?: string[];
    reqGameMode?: string[];
    reqLevel?: number | string | null;
    reqLL?: { trader: string; level: number } | null;
    reqStage?: unknown;
    requireQuests?: { questUid: string; status: string[]; orGroup?: string }[];
    requiredForKappa?: boolean;
    wikiUrl?: string;
    exp?: number | null;
    steps?: QuestStep[];
}

interface QuestRouting {
    byTask: Partial<Record<string, {
        legacy?: boolean;
        faction: string;
        neededKeys: Task["neededKeys"];
        startItems?: Task["startItems"];
        objectives: Partial<Record<string, Omit<Objective, "id" | "text" | "optional"> & { legacyId?: string }>>;
    }>>;
    items: Record<string, Item>;
}

const MAP_ALIASES: Record<string, string> = {
    streets: "streets-of-tarkov",
    lab: "the-lab",
    labyrinth: "the-labyrinth",
    "nighttime-factory": "factory",
};

const keyOf = (name: string) => name.trim().toLowerCase().replace(/\s+/g, "-");
const mapKeyOf = (name: string) => MAP_ALIASES[keyOf(name)] ?? keyOf(name);
const STATUS: Record<string, string> = { done: "complete", taken: "active", failed: "failed" };

async function readJson<T>(url: string, error: string): Promise<T> {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${error} (${response.status})`);
    return response.json();
}

let catalogRequest: Promise<[QuestEntry[], Record<GameMode, QuestRouting>]> | undefined;
function bundledCatalog() {
    catalogRequest ??= Promise.all([
        import("../../data/quests.json").then((module) => module.default as QuestEntry[]),
        readJson<Record<GameMode, QuestRouting>>(routingUrl, "Не удалось загрузить встроенные точки квестов"),
    ]).catch((error) => {
        catalogRequest = undefined;
        throw error;
    });
    return catalogRequest;
}

const mapBundles = { regular: regularMapsUrl, pve: pveMapsUrl };

/** Карты, задания и шаги берём из текущей сборки. */
export async function loadBundle(mode: GameMode): Promise<Bundle> {
    const [base, [catalog, routing]] = await Promise.all([
        readJson<Omit<Bundle, "tasks">>(mapBundles[mode], "Не удалось загрузить встроенные карты"),
        bundledCatalog(),
    ]);
    const local = routing[mode];
    const traderIds = new Map(Object.entries(base.traders).map(([id, trader]) => [trader.key, id]));
    const mapKeys = new Set(base.maps.map((map) => map.key));
    const entries = catalog
        .filter((quest) => (quest.type !== "Legacy" || local.byTask[quest.bsgId]) && quest.active && (!quest.reqGameMode?.includes("SEASON") || mode === "regular"))
        .map((quest) => {
            const ids = [quest.bsgId, ...(quest.bsgIds ?? [])].filter((id) => Object.hasOwn(local.byTask, id));
            // Сохраняем игровые ID прежних вариантов, к которым привязан прогресс.
            return { quest, ids: ids.length ? ids : [quest.bsgId] };
        });
    const idsByUid = new Map(entries.map(({ quest, ids }) => [quest.uid, ids]));

    const tasks = entries.flatMap(({ quest, ids }) => {
        const chapter = quest.type === "Storyline";
        const maps = [...new Set([...(quest.locations ?? []), ...(quest.markerMaps ?? [])].map(mapKeyOf))].filter((key) => mapKeys.has(key));
        const trader = keyOf(quest.trader ?? "");
        const traderReq = quest.reqLL && traderIds.get(keyOf(quest.reqLL.trader));
        const requires = (quest.requireQuests ?? []).flatMap((req) => {
            const [task, ...aliases] = idsByUid.get(req.questUid) ?? [];
            const status = req.status.map((value) => STATUS[value]).filter(Boolean);
            return task && status.length ? [{ task, aliases, status, orGroup: req.orGroup }] : [];
        });
        return ids.map((id): Task => {
            const details = local.byTask[id];
            if (details?.legacy) return { ...details, objectives: Object.values(details.objectives) } as unknown as Task;
            let section: string | undefined;
            const objectives = (quest.steps ?? []).flatMap((step): Objective[] => {
                if (chapter && step.uid.startsWith("sec-")) {
                    section = step.text_l10n?.ru || campaignText(step.uid) || step.text;
                    return [];
                }
                const stepId = step.bsgCondId || step.uid;
                const { legacyId, ...objective } = details?.objectives[stepId] ?? { type: "taskStep", maps: !chapter && maps.length === 1 ? maps : [] };
                const localized = step.text_l10n?.ru || (chapter && campaignText(stepId)) || step.text;
                const text = chapter ? localized.replace(optionalStoryPrefix, "") : localized;
                const amount = /\s+\([xх×](\d+)\)$/iu.exec(text);
                const optional = !!step.optional || (chapter && (optionalStoryPrefix.test(localized) || optionalStoryPrefix.test(step.text)));
                let storyStep: StoryStep | undefined;
                if (chapter) {
                    if (!objective.zones?.length && !objective.locations?.length)
                        objective.zones = campaignZones(stepId, base.maps, mapKeyOf);
                    objective.maps = [...new Set([...objective.maps, ...(step.maps ?? []).map(mapKeyOf),
                        ...(objective.zones ?? []).map(z => z.map)])].filter(key => mapKeys.has(key));
                    if (!objective.maps.length) objective.maps = mentionedStoryMaps(step.text).filter(key => mapKeys.has(key));
                    const presentation = {
                        alternative: step.altGroup,
                        section,
                        conditional: step.conditional || !!section,
                        draft: step.draft,
                        needs: campaignNeeds(step.needs),
                        oneRaid: Number(/Eliminate (?:any )?(\d+).*?(?:single .*raid|one raid)/i.exec(step.text)?.[1]) || undefined,
                        warning: ["679cdee4ce3a208fee0ad65b","690177dcaaed5ef80cdcd1ef"].includes(stepId)
                            ? "Судьба кейса меняет дальнейшие условия. Решение в игре необратимо."
                            : quest.bsgId === "68da33fe00868edcb6025ac4" && (step.options?.length || /offer|betray|evidence to Mr|cooperation/i.test(step.text))
                                ? "Выбор может закрыть концовку. Проверьте ветку Кермана перед действием." : undefined,
                        items: step.items?.map((item) => ({ item: item.item, amount: item.amount, fir: item.fir ?? (item.type === "Find in raid") })),
                        choices: step.options?.map((choice) => ({ id: choice.uid, text: choice.text_l10n?.ru || choice.text })),
                    };
                    storyStep = { ...presentation, action: storyAction(step.text, presentation, !!objective.maps.length) };
                }
                return [{
                    ...objective,
                    id: legacyId ?? stepId,
                    text: amount ? text.slice(0, amount.index) : text,
                    count: amount ? Number(amount[1]) : objective.count,
                    optional,
                    storyStep,
                }];
            });
            return {
                id,
                name: quest.name_l10n?.ru || quest.name,
                trader: traderIds.get(trader) ?? "",
                map: maps.length === 1 ? maps[0] : null,
                maps: chapter ? [...new Set([...maps,...objectives.flatMap(o=>o.maps)])] : maps,
                minPlayerLevel: Number(quest.reqLevel) || 0,
                traderReq: traderReq && quest.reqLL ? [{ trader: traderReq, type: "level", value: quest.reqLL.level }] : [],
                story: !!quest.reqStage,
                chapter,
                noData: !objectives.length,
                kappa: !!quest.requiredForKappa,
                lightkeeper: trader === "lightkeeper",
                faction: details?.faction ?? "Any",
                wiki: quest.wikiUrl,
                experience: quest.exp ?? 0,
                requires,
                neededKeys: details?.neededKeys ?? [],
                startItems: details?.startItems,
                objectives,
            };
        });
    });
    return { ...base, tasks, items: { ...base.items, ...local.items } };
}
