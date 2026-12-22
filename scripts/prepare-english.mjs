// English strings are matched by game ID, never by position in the quest list.
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { getJson, JSON_BASE } from "./sync-data.mjs";

const read = async path => JSON.parse((await readFile(path, "utf8")).replace(/^\uFEFF/, ""));
const routing = await read("data/quest-routing.json");
const catalog = await read("data/quests.json");
const { review } = await import("./review-quests.mjs");
const additions = review(catalog, routing);
const output = "data/quest-en.json";
const directory = process.argv[2];
const previous = await read(output).catch(() => ({}));
const result = {};

for (const mode of ["regular", "pve"]) {
    const { byTask, items } = routing[mode];
    const keys = new Set();
    for (const task of Object.values(byTask)) {
        if (!task.legacy) continue;
        keys.add(task.id + " name");
        for (const objective of Object.values(task.objectives)) keys.add(objective.id);
    }
    const strings = result[mode] = {};
    if (!keys.size) continue; // Story-only builds already have English text.
    const required = [...keys];
    for (const id of Object.keys(items)) {
        keys.add(id + " Name");
        keys.add(id + " ShortName");
    }
    let source = { ...additions, ...previous[mode] };
    const valid = key => typeof source[key] === "string" && source[key].trim() &&
        source[key] !== key && !/[а-яё]/i.test(source[key]);
    if (directory || !required.every(valid) || [...keys].some(key => !(key in source))) {
        const load = async (kind, file) => directory
            ? read(join(directory, mode + "-" + file + ".json"))
            : getJson(JSON_BASE + "/" + mode + "/" + kind + "_en");
        const [quests, equipment] = await Promise.all([load("tasks", "en"), load("items", "items")]);
        source = { ...source, ...equipment.data, ...quests.data };
        // The English ammo catalogue uses Cyrillic TT in a few calibre names.
        for (const key of keys) {
            if (key.endsWith(" Name") && typeof source[key] === "string")
                source[key] = source[key].replaceAll("ТТ", "TT");
        }
    }
    const missing = required.filter(key => !valid(key));
    if (missing.length) throw Error(mode + ": missing English quest strings: " + missing.join(", "));
    for (const key of keys) strings[key] = valid(key) ? source[key] : null;
    console.log(mode, required.length, "English quest strings verified");
}
await writeFile("data/reviewed-routing.json", JSON.stringify(routing));
await writeFile("data/reviewed-quests.json", JSON.stringify(catalog));
await writeFile(output, JSON.stringify(result));
