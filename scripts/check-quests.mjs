// Only fingerprints leave the local build. Never publish the private catalog.
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { questSource } from "./quest-source.mjs";
import { JSON_BASE } from "./sync-data.mjs";
import { review } from "./review-quests.mjs";
import delta from "./quest-delta.json" with { type: "json" };

const read = async path => JSON.parse((await readFile(path, "utf8")).replace(/^\uFEFF/, ""));
const offline = process.env.SHERPA_QUEST_SOURCES;
const load = (file, url) => offline ? read(join(offline, file + ".json")) :
    questSource(url);
const remoteOnly = process.argv.includes("--sources-only");
const record = process.argv.includes("--record");
if (record && remoteOnly) throw Error("Recording requires a local catalog");
const manifest = "scripts/quest-baseline.json";
const before = record ? {} : await read(manifest);
const now = {};
let errors = 0;
function check(id, actual, expected) {
    if (isDeepStrictEqual(actual, expected)) return;
    if (++errors <= 60) console.error(id, JSON.stringify(actual)?.slice(0, 120), "!=", JSON.stringify(expected)?.slice(0, 120));
}
function fingerprint(key, value) {
    const json = JSON.stringify(value, (_, v) => v && typeof v === "object" && !Array.isArray(v)
        ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v);
    now[key] = createHash("sha256").update(json).digest("hex");
    if (!record && before[key] !== now[key]) check(key, before[key] ? "changed" : "new", "reviewed");
}
function bilingual(id, ru, en) {
    check(id + " RU", !!ru && /[а-яё]/i.test(ru), true);
    check(id + " EN", !!en && en !== id && /[a-z]/i.test(en) && !/[а-яё]/i.test(en), true);
}
const catalog = remoteOnly ? [] : await read("data/quests.json");
const routing = remoteOnly ? {} : await read("data/quest-routing.json");
const english = remoteOnly ? {} : await read("data/quest-en.json");
const story = (await load("story", "https://raw.githubusercontent.com/szepiz/tarkov-quest-data/HEAD/api/maps.json")).story.chapters;
if (!story.length) throw Error("Empty story");
const labels = await read("src/lib/storyRu.json");
const points = await read("src/lib/storyPoints.json");
const ui = await read("src/lib/en.json");
const chapters = catalog.filter(q => q.type === "Storyline" && q.active);
if (!remoteOnly) check("chapters", chapters.map(c => c.uid), story.map(c => c.id));
for (const c of story) {
    fingerprint("story/" + c.id, c);
    const local = chapters.find(q => q.uid === c.id);
    if (!remoteOnly) {
        check(c.id, local?.bsgId, c.questId);
        check(c.id + " requires", local?.requireQuests.map(r => r.questUid), c.requires);
        check(c.id + " order", local?.steps.map(s => s.uid), c.objectives.map(o => o.id));
    }
    for (const [i, o] of c.objectives.entries()) {
        const s = local?.steps[i];
        if (s) check(c.id + "/" + o.id, [s.text, s.maps, s.needs, s.optional, s.draft],
            [o.description, o.maps, o.needs, o.type === "optional", !!o.synthetic]);
        bilingual(o.id, s?.text_l10n?.ru || points[o.id]?.ru || labels[o.id], o.description);
    }
}
if (remoteOnly) {
    for (const c of story) chapters.push({ uid: c.id, type: "Storyline", steps: c.objectives.map(o => ({
        uid: o.id, text: o.description, maps: o.maps, optional: o.type === "optional",
    })) });
}
review(remoteOnly ? chapters : catalog, routing);
for (const q of chapters) {
    if (!remoteOnly) bilingual(q.uid, q.name, ui[q.name]);
    check(q.uid + " duplicate steps", new Set(q.steps.map(s => s.uid)).size, q.steps.length);
    for (const s of q.steps) bilingual(s.uid, s.text_l10n?.ru || points[s.uid]?.ru || labels[s.uid], s.text);
}
console.log("Story", story.length, "chapters,", story.flatMap(c => c.objectives).filter(o => !o.id.startsWith("sec-")).length, "steps,", story.filter(c => c.wip).length, "WIP chapters");
for (const mode of ["regular", "pve"]) {
    const [data, ru, en] = await Promise.all(["tasks", "tasks_ru", "tasks_en"].map(async kind =>
        (await load(mode + "-" + kind + "-node", JSON_BASE + "/" + mode + "/" + kind)).data));
    const tasks = Object.values(data.tasks);
    if (!tasks.length) throw Error("Empty " + mode);
    const steps = chapters.flatMap(c => c.steps).filter(s => !s.uid.startsWith("sec-") && !s.heading && (!s.mode || s.mode === mode));
    console.log(mode, steps.length, "reviewed story steps");
    check(mode + " story steps", steps.length, 539);
    const ids = new Set(steps.map(s => s.uid));
    for (const id of ["wiki-the-ticket-1s27h1l", "wiki-the-ticket-1snh2j9"]) check(id, ids.has(id), mode === "regular");
    for (const id of ["wiki-the-ticket-upus30", "wiki-the-ticket-2f3qsj"]) check(id, ids.has(id), mode === "pve");
    const counts = { "the-unheard": 37, "blue-fire": 13, "they-are-already-here": 40,
        "accidental-witness": 31, "the-labyrinth": 23, "the-ticket": 156, boreas: 108 };
    for (const chapter of chapters) {
        if (counts[chapter.uid]) check(mode + "/" + chapter.uid, chapter.steps.filter(s => ids.has(s.uid)).length, counts[chapter.uid]);
    }
    const maps = (await read("assets/maps/" + mode + ".json")).maps;
    const key = new Map(maps.flatMap(m => m.ids.map(id => [id, m.key])));
    const mapKeys = ids => [...new Set(ids.map(id => key.get(id)).filter(Boolean))].sort();
    const local = routing[mode]?.byTask;
    const ruFix = { ...delta.ru, ...Object.fromEntries(delta.add.flatMap(t => Object.values(t.objectives).map(o => [o.id, o.text]))) };
    if (local) check(mode + " IDs", Object.keys(local).sort(), tasks.map(t => t.id).sort());
    for (const t of tasks) {
        const id = mode + "/" + t.id;
        const strings = [t.name, ...t.objectives.map(o => o.description)].map(k => [ru[k], en[k]]);
        fingerprint(id, [t, strings]);
        const rule = delta.rules[t.id];
        check(id + " delay", rule?.delay, t.availableDelaySecondsMin ? [t.availableDelaySecondsMin, t.availableDelaySecondsMax] : undefined);
        check(id + " conflicts", rule?.conflicts ?? [], t.failConditions.filter(o => o.type === "taskStatus").map(o => o.task).sort());
        check(id + " warning", !!rule?.warning, t.failConditions.some(o => o.type !== "taskStatus"));
        if (rule?.warning) bilingual(id, rule.warning, ui[rule.warning]);
        const a = local?.[t.id];
        if (!remoteOnly && !a) { check(id, "missing", "present"); continue; }
        bilingual(t.id, a ? a.name : ru[t.name], a ? english[mode][t.name] : en[t.name]);
        if (a) {
            check(id + " catalog", catalog.some(q => q.active && q.bsgId === t.id), true);
            check(id + " title", [a.name, english[mode][t.name]], [ru[t.name], en[t.name]]);
            const fields = { trader: t.trader, minPlayerLevel: t.minPlayerLevel, requires: t.taskRequirements,
                traderReq: t.traderRequirements.map(r => ({ trader: r.trader, type: r.requirementType, value: r.value })),
                kappa: t.kappaRequired, lightkeeper: t.lightkeeperRequired, experience: t.experience,
                faction: t.factionName, map: key.get(t.map) ?? null };
            for (const [field, value] of Object.entries(fields)) check(id + " " + field, a[field], value);
            check(id + " order", Object.keys(a.objectives), t.objectives.map(o => o.id));
        }
        for (const o of t.objectives) {
            const path = id + "/" + o.id;
            const v = a?.objectives[o.id];
            const expected = ruFix[o.id] ?? ru[o.description];
            bilingual(o.id, a ? v?.text : expected, a ? english[mode][o.id] : en[o.description]);
            if (!v) continue;
            check(path + " text", [v.text, english[mode][o.id]], [expected, en[o.description]]);
            check(path + " requirements", [v.type, v.count ?? 1, !!v.optional, !!v.fir, v.markerItem],
                [o.type, o.count ?? 1, !!o.optional, !!o.foundInRaid, o.markerItem]);
            check(path + " maps", [...v.maps].sort(), mapKeys(o.maps ?? []));
            check(path + " items", [...v.items ?? []].sort(), [...o.items ?? o.useAny ?? (o.item ? [o.item] : [])].sort());
        }
    }
    console.log(mode, tasks.length, "tasks,", tasks.flatMap(t => t.objectives).length, "objectives");
}
for (const id of Object.keys(before)) if (!now[id]) check(id, "removed", "present");
if (errors) throw Error(errors + " quest discrepancies");
if (record) await writeFile(manifest, JSON.stringify(now, null, 2) + "\n");
