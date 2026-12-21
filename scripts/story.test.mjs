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
    assert.equal(all.length,137);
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
