import { ui } from "../lib/i18n";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import { colors, limit, line, pack, prefix, readEdits, renderPlan, unpack, valid, type Box, type Edit, type Kind } from "../lib/mapEdits";
import { refreshPlans, type StyledEntry } from "../lib/styledMaps";
import "./MapEditor.css";

const tools = {
    pan: ["Обзор", "Перетаскивайте схему. Нажмите на свою правку, чтобы удалить её.", "M4 12h16M12 4v16M7 9l-3 3 3 3M17 9l3 3-3 3M9 7l3-3 3 3M9 17l3 3 3-3"],
    wall: ["Стена", "Проведите линию вдоль стены. Навигатор будет её обходить.", "M3 5h18v14H3zM3 12h18M9 5v7m6 0v7"],
    door: ["Проход", "Проведите линию поперёк стены, соединив два участка пола.", "M4 20h16M7 20V4h10v16M13 12h1"],
    floor: ["Пол", "Выделите прямоугольник, по которому можно пройти.", "M3 6h18v12H3zM3 12h18M12 6v12"],
    void: ["Пустота", "Закройте лишний участок прямоугольником. Проход будет запрещён.", "M3 6h18v12H3zM3 18L15 6M10 18L21 7"],
};
type Tool = keyof typeof tools;
type Gesture = { id: number; x: number; y: number; view: Box; kind?: Kind };

function download(name: string, content: string, type: string) {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Shape({ edit: e, active, select }: { edit: Edit; active?: boolean; select?: () => void }) {
    const color = active ? "#ffc36b" : colors[e.kind];
    const props = { onClick: select, cursor: select ? "pointer" : undefined };
    return line(e.kind)
        ? <line {...props} stroke={color} strokeWidth={e.width} strokeLinecap="square" x1={e.x1} y1={e.y1} x2={e.x2} y2={e.y2} />
        : <rect {...props} fill={color} x={Math.min(e.x1,e.x2)} y={Math.min(e.y1,e.y2)}
            width={Math.abs(e.x1-e.x2)} height={Math.abs(e.y1-e.y2)} />;
}

export function MapEditor({ entry, title, close }: { entry: StyledEntry; title: string; close: (saved: boolean) => void }) {
    const { file } = entry, box = entry.box!;
    const image = entry.artwork?.box ?? box;
    const [x,y,w,h] = entry.focus ?? box;
    const fit: Box = [x-w*.04,y-h*.04,w*1.08,h*1.08];
    const picker = useRef<HTMLInputElement>(null);
    const dialog = useRef<HTMLDialogElement>(null);
    const canvas = useRef<SVGSVGElement>(null);
    const gesture = useRef<Gesture | null>(null);
    const [view, setView] = useState<Box>(fit);
    const [tool, setTool] = useState<Tool>("pan");
    const [width, setWidth] = useState(12);
    const [orthogonal, setOrthogonal] = useState(true);
    const [draft, setDraft] = useState<Edit>();
    const [history, setHistory] = useState(() => [readEdits(file, box)]);
    const [index, setIndex] = useState(0);
    const [selected, select] = useState(-1);
    const [error, setError] = useState("");
    const [discard, setDiscard] = useState(false);
    const edits = history[index];
    const dirty = index !== 0;

    useEffect(() => {
        const el = dialog.current!;
        el.showModal();
        return () => el.close();
    }, []);

    function change(next: Edit[]) {
        if (next.length > limit) return setError(ui("Достигнут предел в 500 правок на этаж"));
        setHistory([...history.slice(0, index + 1), next]);
        step(index + 1);
    }
    function step(n: number) {
        gesture.current = null;
        setDraft(undefined);
        setIndex(n);
        select(-1);
        setError("");
        setDiscard(false);
    }
    function save() {
        try {
            if (edits.length) localStorage.setItem(prefix + file, pack(file, edits));
            else localStorage.removeItem(prefix + file);
        } catch { return setError(ui("Не удалось сохранить. Скачайте правки в JSON.")); }
        refreshPlans();
        close(true);
    }
    async function load(f: File) {
        try {
            if (f.size > 128000) return setError(ui("Слишком большой файл"));
            change(unpack(await f.text(), file, box));
        } catch (e) { setError(e instanceof SyntaxError ? ui("Неверный формат JSON") : String(e)); }
    }

    function point(x: number, y: number) {
        return new DOMPoint(x,y).matrixTransform(canvas.current!.getScreenCTM()!.inverse());
    }
    function zoom(k: number, p = new DOMPoint(view[0]+view[2]/2, view[1]+view[3]/2)) {
        if (gesture.current) return;
        k = Math.max(fit[2]/80, Math.min(fit[2]*2,view[2]*k)) / view[2];
        setView([p.x+(view[0]-p.x)*k, p.y+(view[1]-p.y)*k, view[2]*k, view[3]*k]);
    }
    function start(e: PointerEvent<SVGSVGElement>) {
        if (gesture.current || e.button > 1) return;
        if (tool === "pan" && e.button === 0 && e.target !== e.currentTarget) return;
        select(-1);
        setDiscard(false);
        const pan = tool === "pan" || e.button === 1;
        const p = pan ? { x: e.clientX, y: e.clientY } : point(e.clientX,e.clientY);
        e.currentTarget.setPointerCapture(e.pointerId);
        gesture.current = { id: e.pointerId, x: p.x, y: p.y, view, kind: pan ? undefined : tool };
    }
    function move(e: PointerEvent<SVGSVGElement>, finish = false) {
        const g = gesture.current;
        if (!g || g.id !== e.pointerId) return;
        if (finish) gesture.current = null;
        if (!g.kind) {
            const scale = canvas.current!.getScreenCTM()!.a;
            setView([g.view[0]+(g.x-e.clientX)/scale, g.view[1]+(g.y-e.clientY)/scale, view[2], view[3]]);
            return;
        }
        const p = point(e.clientX,e.clientY);
        const edit = { kind:g.kind, width, x1:Math.round(g.x), y1:Math.round(g.y), x2:Math.round(p.x), y2:Math.round(p.y) };
        if (line(g.kind) && orthogonal !== e.shiftKey) {
            if (Math.abs(edit.x1-edit.x2) > Math.abs(edit.y1-edit.y2)) edit.y2 = edit.y1;
            else edit.x2 = edit.x1;
        }
        if (!finish) return setDraft(edit);
        setDraft(undefined);
        if (valid(edit, box)) change([...edits, edit]);
        else setError(ui("Проведите более длинную линию или выделите область внутри карты"));
    }

    const exit = () => dirty ? setDiscard(true) : close(false);
    const remove = () => change(edits.filter((_,i) => i !== selected));
    return createPortal(<dialog className="map-editor" ref={dialog} aria-label={ui("Редактор карты")}
        onCancel={e => { e.preventDefault(); if (discard) setDiscard(false); else exit(); }}
        onKeyDown={e => {
            e.stopPropagation();
            if (e.key === "Delete" && selected >= 0) remove();
            if (!e.ctrlKey) return;
            if (["KeyZ","KeyY","KeyS"].includes(e.code)) e.preventDefault();
            if (e.code === "KeyS") save();
            else if (e.code === "KeyZ" && !e.shiftKey && index) step(index-1);
            else if ((e.code === "KeyY" || (e.code === "KeyZ" && e.shiftKey)) && history[index+1]) step(index+1);
        }}>
        <div className="me-head">
            <div><small>{ui("SHERPA / РЕДАКТОР КАРТЫ")}</small><strong>{title}</strong></div>
            <button disabled={!index} title="Ctrl+Z" onClick={() => step(index-1)}>{ui("↶ Отменить")}</button>
            <button disabled={!history[index+1]} title="Ctrl+Y" onClick={() => step(index+1)}>{ui("↷ Повторить")}</button>
            <button className="me-primary" onClick={save}>{ui("Сохранить")}</button>
            <button onClick={exit}>{ui("Закрыть")}</button>
        </div>
        <div className="me-body">
            <aside>
                <small>{ui("ИНСТРУМЕНТЫ")}</small>
                {(Object.keys(tools) as Tool[]).map(t =>
                    <button key={t} aria-pressed={tool === t} onClick={() => { setTool(t); select(-1); setError(""); }}>
                        <svg width="19" height="19" viewBox="0 0 24 24"><path d={tools[t][2]} fill="none" stroke="currentColor" strokeWidth="1.6"/></svg>
                        {ui(tools[t][0])}
                    </button>)}
                <p>{ui(tools[tool][1])}</p>
                {tool !== "pan" && line(tool) && <>
                    <label>{ui("Ширина ·")} {(width/10).toFixed(1)} {ui("м")}
                        <input type="range" min="8" max="50" value={width} onChange={e => setWidth(+e.target.value)}/>
                    </label>
                    <label><input type="checkbox" checked={orthogonal} onChange={() => setOrthogonal(!orthogonal)}/> {ui("По осям · Shift")}</label>
                </>}
                {selected >= 0 && <button onClick={remove}>{ui("Удалить правку")}</button>}
                <div className="me-files">
                    <small>{ui("ПРАВКИ ·")} {edits.length}</small>
                    <input ref={picker} hidden type="file" accept=".json" onChange={e => {
                        const f = e.target.files?.[0];
                        e.target.value = "";
                        if (f) void load(f);
                    }}/>
                    <button onClick={() => picker.current?.click()}>{ui("Загрузить JSON")}</button>
                    <button onClick={() => download(file+".json",pack(file,edits),"application/json")}>{ui("Скачать JSON")}</button>
                    <button onClick={() => download(file+".svg",decodeURIComponent(renderPlan(entry.plan!,edits).split(",")[1]),"image/svg+xml")}>{ui("Скачать SVG")}</button>
                    <button disabled={!edits.length} onClick={() => change([])}>{ui("Вернуть оригинал")}</button>
                </div>
            </aside>
            <div className="me-stage">
                <svg ref={canvas} style={{cursor: tool === "pan" ? "grab" : "crosshair"}} viewBox={view.join(" ")}
                    onWheel={e => zoom(e.deltaY > 0 ? 1.2 : 1/1.2, point(e.clientX,e.clientY))}
                    onPointerDown={start} onPointerMove={e => move(e)} onPointerUp={e => move(e,true)}
                    onLostPointerCapture={() => { gesture.current = null; setDraft(undefined); }}>
                    <image href={entry.plan} x={image[0]} y={image[1]} width={image[2]} height={image[3]} pointerEvents="none"/>
                    {edits.map((edit,i) => <Shape key={i} edit={edit} active={selected === i} select={tool === "pan" ? () => select(i) : undefined}/>)}
                    {draft && <g opacity=".8" pointerEvents="none"><Shape edit={draft}/></g>}
                </svg>
                <div className="me-zoom">
                    <button onClick={() => zoom(1.4)}>−</button>
                    <button title={ui("Весь этаж")} onClick={() => setView(fit)}>{Math.round(100*fit[2]/view[2])}%</button>
                    <button onClick={() => zoom(1/1.4)}>+</button>
                </div>
                {discard && <div className="me-alert">{ui("Закрыть без сохранения?")}
                    <button onClick={() => setDiscard(false)}>{ui("Остаться")}</button>
                    <button onClick={() => close(false)}>{ui("Закрыть без сохранения")}</button>
                </div>}
            </div>
        </div>
        <div className="me-status" role="status">
            <span>{error || (dirty ? ui("Есть несохранённые правки") : ui("Локальная схема"))}</span>
            {ui("Колесо для масштаба · Зажмите колесо для перемещения")}
        </div>
    </dialog>, document.body);
}
