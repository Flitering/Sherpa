import test from "node:test";
import assert from "node:assert/strict";
import { readFriend, sharePlayer, overlaps } from "../src/lib/squad.ts";
import { automatic, exitNote } from "../src/lib/exits.ts";

const task = {id:"q",objectives:[{id:"a"},{id:"b"}]};
const player = {id:"test",name:"Имя",level:22,tasks:{q:"active"},objectivesDone:{a:true},private:"path"};
const file = JSON.stringify(sharePlayer("regular",player));
test("Только один игрок, обновление по ID и пересечение целей",()=>{
    assert.ok(!file.includes("path"));
    const friend=readFriend(file,"regular",[task],"me");
    assert.equal(friend.id,"friend-test");
    const result=overlaps([task],[friend,{...player,id:"me"}],"me");
    assert.deepEqual(result[0].common.map(o=>o.id),["b"]);
    assert.deepEqual(overlaps([task],[friend,{...player,id:"me",tasks:{q:"done"}}],"me"),[]);
});
test("Профиль владельца, другой режим, подмена справочника и неверные статусы",()=>{
    assert.throws(()=>readFriend(file,"regular",[task],"test"));
    assert.throws(()=>readFriend(file,"pve",[task],"me"));
    assert.throws(()=>readFriend(file,"regular",[],"me"));
    assert.throws(()=>readFriend(file.replace("active","bogus"),"regular",[task],"me"));
});
test("Выходы привязаны к рейду, условия не снимаются скриншотом",()=>{
    const map={key:"customs",extracts:["ЗБ-1011","ЗБ-1013","Старая заправка","Такси","Неизвестный"].map(name=>({name}))};
    assert.deepEqual([...automatic(map,false)],["ЗБ-1011"]);
    assert.equal(automatic(map,true).size,0);
    assert.equal(automatic(map,true,["ЗБ-1013"]).size,0);
    assert.deepEqual([...automatic(map,true,map.extracts.map(e=>e.name))],["ЗБ-1011"]);
    assert.match(exitNote(map,map.extracts[1],{}),/ключ/);
    assert.equal(automatic({key:"factory",extracts:[{name:"Ворота 3"}]},true).size,1);
    assert.equal(automatic({key:"factory",extracts:[{name:"Ворота 3"}]},true,[]).size,0);
});
