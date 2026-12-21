import test from "node:test";
import assert from "node:assert/strict";
import {currentStep, correctedTasks, campaignZones} from "../src/lib/campaign.ts";
import marks from "../src/lib/storyPoints.json" with {type:"json"};

test("Choice and completion stay local to each player", () => {
    const task = {id:"a", objectives:[{id:"x",optional:true},{id:"y",storyStep:{conditional:true}},{id:"z"}]};
    const player = {objectivesDone:{},storyFocus:{a:"y"}};
    assert.equal(currentStep(task,player).id,"y");
    assert.equal(currentStep(task,{objectivesDone:{}}).id,"z");
    player.objectivesDone.y = true;
    assert.equal(currentStep(task,player).id,"z");
    player.objectivesDone.z = true;
    assert.equal(currentStep(task,player),undefined);
});

test("Map points are finite and edits cannot affect another visit", () => {
    const maps = [...new Set(Object.values(marks).flatMap(m=>m.places.map(p=>p.map)))].map(key=>({key,display:{layers:[]}}));
    const zonesFor = id => campaignZones(id,maps,k=>k);
    const all = Object.keys(marks).flatMap(zonesFor);
    assert.equal(all.length,151);
    assert.ok(all.every(z=>z.approx && Object.values(z.position).every(Number.isFinite)));
    const zones = zonesFor("the-ticket-main-31");
    assert.equal(zones.length,1);
    assert.deepEqual(zones,zonesFor("68c6a5ed545269faf1c4b157"));
    const saved = {x:1,y:2,z:3};
    const [task] = correctedTasks([{chapter:true,objectives:[{id:"a",zones},{id:"b",zones}]}],{["a/"+zones[0].map+"/0"]:saved});
    assert.deepEqual(task.objectives[0].zones[0].position,saved);
    assert.equal(task.objectives[1].zones[0].approx,true);
    assert.deepEqual(zonesFor("missing"),[]);
});

test("Manual branch stops at the next condition", () => {
    const task = {id:"a",objectives:["one","one","two"].map((section,id)=>({id:String(id),storyStep:{section,conditional:true}}))};
    const player = {storyFocus:{a:"0"}, objectivesDone:{0:true}};
    assert.equal(currentStep(task,player).id,"1");
    player.objectivesDone[1] = true;
    assert.equal(currentStep(task,player),undefined);
});

test("Russian coverage, Terminal alternatives and trader handover", async () => {
    const { campaignText, campaignNeeds } = await import("../src/lib/campaign.ts");
    const { default: labels } = await import("../src/lib/storyRu.json", { with: {type:"json"} });
    const ids = [...Object.keys(labels), ...Object.keys(marks)];
    assert.equal(new Set(ids).size,545);
    for(const id of ids) assert.match(campaignText(id), /[а-яё]/iu, id);
    assert.equal(campaignNeeds("Toolset"), "Набор инструментов");
    const maps = [{key:"Terminal", display:{layers:[]}}];
    assert.equal(campaignZones("wiki-the-ticket-1p6hd1r",maps,k=>k).length,9);
    assert.equal(marks["69b2b143b6449f7050b302ed"],undefined);
    assert.equal(Object.values(marks).find(m=>m.ru.includes("АМГ-10")).places.length,3);
});

test("Approach and landmark stay separate until a manual correction", () => {
    const id = "69ba8edc64dd474d456ab839";
    const zones = campaignZones(id,[{key:"icebreaker",display:{layers:[]}}],()=> "icebreaker");
    const [{position,landmark}] = zones;
    assert.equal(position.y,landmark.y);
    assert.notEqual(position.z,landmark.z);
    const [task] = correctedTasks([{chapter:true,objectives:[{id,zones}]}],{[id+"/icebreaker/0"]:position});
    assert.equal(task.objectives[0].zones[0].landmark,undefined);
});
