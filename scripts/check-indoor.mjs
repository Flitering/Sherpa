// Run after npm run build. Uses the real SVG masks and path workers in an isolated profile.
import { strict as assert } from "node:assert";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron } from "playwright-core";
import { createServer } from "vite";

const profile = await mkdtemp(join(tmpdir(), "sherpa-indoor-"));
const server = await createServer({ server: { host: "127.0.0.1", port: 0, strictPort: false } });
let app;
try {
    await server.listen();
    const url = server.resolvedUrls.local[0];
    app = await _electron.launch({
        args: ["."],
        env: { ...process.env, SHERPA_TEST: "1", SHERPA_USER_DIR: profile },
    });
    const page = await app.firstWindow();
    await page.route(url, r => r.fulfill({ contentType: "text/html", body: "<html></html>" }));
    await page.goto(url);
    const results = await page.evaluate(async () => {
        const { loadBundle } = await import("/src/lib/bundle.ts");
        const { IndoorRoutes } = await import("/src/lib/indoorRoutes.ts");
        const { loadStyled } = await import("/src/lib/styledMaps.ts");
        const { labyrinthPits } = await import("/src/lib/pits.ts");
        const { floorLabels } = await import("/src/lib/indoor.ts");
        const { heatmapFor } = await import("/src/lib/heatmap.ts");
        const { stairs, calibrateDecks } = await import("/src/lib/passages.ts");
        const results = [];
        for (const mode of ["regular", "pve"]) {
            const bundle = await loadBundle(mode);
            const objectives = bundle.tasks.filter(t => t.chapter).flatMap(t => t.objectives);
            for (const key of ["icebreaker", "the-lab", "the-labyrinth"]) {
                const map = bundle.maps.find(m => m.key === key);
                calibrateDecks(map.display);
                const svc = new IndoorRoutes(map, await loadStyled());
                const positions = objectives.flatMap(o => (o.zones ?? []).filter(z => z.map === key).map(z => z.position));
                const points = [...new Map(positions.map(p => [JSON.stringify(p), p])).values()];
                const pairs = points.flatMap(a => points.filter(b => a !== b).map(b => [a,b]));
                const paths = await svc.legs(pairs);
                const links = stairs(key);
                const flights = await svc.legs([...links,...links.map(([a,b])=>[b,a])]);
                if (flights.some(p => p?.sections.length !== 2)) throw Error("Broken stairs on " + key + ": " + flights.flatMap((p,i)=>p?.sections.length===2?[]:[JSON.stringify(links[i%links.length])]).join("; "));
                if (heatmapFor(map, [])) throw Error("Unexpected heatmap on " + key);
                if (key === "icebreaker") {
                    for (const layer of map.display.layers) {
                        if (floorLabels(map.display,layer.tilePath).length < 2) throw Error("Missing labels: " + layer.name);
                    }
                    const engine = {x:-1.6,y:2,z:-19.5};
                    const storage = {x:0,y:17,z:29};
                    for (const path of await svc.legs([[engine,storage],[storage,engine]])) {
                        if (!path) throw Error("Engine room disconnected");
                    }
                    for (const [i,[a,b]] of pairs.entries()) {
                        const events = paths[i]?.sections.map(s => s.transition) ?? [];
                        if (a.y !== 42 && b.y === 42 && !events.includes("Люк")) throw Error("Bridge bypass");
                        if (a.y === 42 && b.y !== 42 && !events.includes("Дверь")) throw Error("Missing side exit");
                    }
                }
                if (key === "the-labyrinth") {
                    for (const {position} of labyrinthPits()) {
                        for (const path of paths) {
                            if (!path) continue;
                            for (let i = 1; i < path.points.length; i++) {
                                const [x,z] = path.points[i-1], [a,b] = path.points[i];
                                const steps = Math.ceil(Math.hypot(a-x,b-z) * 20);
                                for (let j = 0; j <= steps; j++) {
                                    const t = j / (steps || 1);
                                    if (Math.abs(x+(a-x)*t-position.x) <= 1.7 && Math.abs(z+(b-z)*t-position.z) <= 1.7)
                                        throw Error("Pit crossed at " + JSON.stringify(position));
                                }
                            }
                        }
                    }
                }
                results.push({mode, key, points: points.length, total: pairs.length, valid: paths.filter(Boolean).length});
                svc.dispose();
            }
        }
        return results;
    });
    console.table(results);
    for (const result of results) {
        assert.ok(result.points >= {icebreaker:15, "the-lab":12, "the-labyrinth":9}[result.key]);
        assert.equal(result.valid, result.total);
    }
} finally {
    await app?.close();
    await server.close();
}
