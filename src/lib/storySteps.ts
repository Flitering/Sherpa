import type { StoryStep } from "../types";

const MAP_NAMES: Record<string, string> = {
    "streets of tarkov": "streets-of-tarkov",
    streets: "streets-of-tarkov",
    "ground zero": "ground-zero",
    "the labyrinth": "the-labyrinth",
    labyrinth: "the-labyrinth",
    "the lab": "the-lab",
    "port terminal": "terminal",
    terminal: "terminal",
    customs: "customs",
    factory: "factory",
    woods: "woods",
    lighthouse: "lighthouse",
    interchange: "interchange",
    reserve: "reserve",
    shoreline: "shoreline",
    icebreaker: "icebreaker",
};

const mapName = new RegExp(`\\b(?:${Object.keys(MAP_NAMES).join("|")})\\b`, "gi");
const locationPrefix = /(?:\b(?:on|in|at|from|to|of|into|inside|via|through|visit|enter|access|escape)\s+(?:the\s+)?|\(\s*)$/i;
const mapSeparator = /^(?:\s*,\s*(?:and\s+)?|\s+(?:and|or)\s+)$/i;

/** У шагов нет координат в справочнике. Используем явно названные карты, не подставляя всю главу. */
export function mentionedStoryMaps(text: string): string[] {
    const maps = new Set<string>();
    let end = -1;
    for (const match of text.matchAll(mapName)) {
        const index = match.index;
        if (!locationPrefix.test(text.slice(0, index)) && (end < 0 || !mapSeparator.test(text.slice(end, index)))) continue;
        maps.add(MAP_NAMES[match[0].toLowerCase()]);
        end = index + match[0].length;
    }
    return [...maps];
}

export const optionalStoryPrefix = /^\s*\((?:optional|опционально|необязательно)\)\s*/iu;

export function storyAction(text: string, step: Omit<StoryStep, "action">, hasMap: boolean): StoryStep["action"] {
    const action = text.replace(optionalStoryPrefix, "").replace(/^if\b[^:]+:\s*/i, "").replace(/^or\s+/i, "");
    if (step.choices?.length) return "choice";
    if (/^(?:hand over|deliver|bring)\b/i.test(action)) return "giveItem";
    if (/^(?:find|collect|obtain|retrieve|pick up|take|locate and|search for|gather(?! information))\b/i.test(action)) return "findItem";
    if (/^(?:talk|tell|ask|contact|report to|interrogate)\b/i.test(action)) return "dialogue";
    if (/^(?:survive|extract|escape)\b/i.test(action)) return "extract";
    if (/^wait\b/i.test(action)) return "wait";
    if (/^(?:visit|locate|search|enter|access|arrive|reach the)\b/i.test(action)) return "visit";
    if (step.items?.some((item) => item.fir)) return "findItem";
    if (hasMap && step.alternative) return "visit";
    return "taskStep";
}
