import { ui } from "../lib/i18n";
import SquadShare from "./SquadShare";
import type { Player, Bundle } from "../types";
import { exportState, importState, newPlayer, removePlayer, type AppState } from "../lib/store";
import { desktop } from "../lib/desktop";
import DeletePlayer from "./DeletePlayer";

interface Props {
    bundle: Bundle;
    state: AppState;
    setState: (s: AppState) => void;
}

export default function PlayersTab({ state, setState, bundle }: Props) {
    const update = (id: string, patch: Partial<Player>) =>
        setState({ ...state, players: state.players.map((p) => (p.id === id ? { ...p, ...patch } : p)) });

    return (
        <div className="tab">
            <SquadShare key={state.mode+state.activePlayer} state={state} setState={setState} bundle={bundle}/>
            <p className="hint">{ui("Маршрут строится по активным квестам всех игроков в списке. Общие цели сливаются в одну точку.")}</p>
            {state.players.map((p) => (
                <div className="player" key={p.id}>
                    <label className="me" title={ui("Этот игрок — ты: к нему применяются логи игры и скриншоты с этого компьютера")}>
                        <input type="radio" name="me" checked={state.activePlayer === p.id} onChange={() => setState({ ...state, activePlayer: p.id })} />
                        {ui("это я")}
                    </label>
                    <input type="color" value={p.color} onChange={(e) => update(p.id, { color: e.target.value })} />
                    <input className="pname" value={p.name} onChange={(e) => update(p.id, { name: e.target.value })} />
                    <label>
                        {ui("ур.")}
                        <input type="number" min={1} max={79} value={p.level} onChange={(e) => update(p.id, { level: Number(e.target.value) || 1 })} />
                    </label>
                    <span className="muted">
                        {Object.values(p.tasks).filter((s) => s === "active").length} {ui("акт. /")} {Object.values(p.tasks).filter((s) => s === "done").length} {ui("вып.")}
                        {p.sharedAt && <small style={{display:"block"}}>{ui("Файл ·")} {new Date(p.sharedAt).toLocaleDateString(document.documentElement.lang)}</small>}
                    </span>
                    {state.players.length > 1 && <DeletePlayer name={p.name} onDelete={() => setState(removePlayer(state, p.id))} />}
                </div>
            ))}
            <div className="row">
                <button onClick={() => setState({ ...state, players: [...state.players, newPlayer(ui`Игрок ${state.players.length + 1}`, state.players.length)] })}>{ui("+ Игрок")}</button>
                <button onClick={() => exportState(state)}>{ui("Резервная копия группы")}</button>
                <label className="button">
                    {ui("Восстановить всю группу")}
                    <input
                        type="file"
                        accept="application/json"
                        hidden
                        onChange={async (e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            try {
                                const next = await importState(f);
                                if(confirm(ui("Заменить всю группу и настройки данными из резервной копии?"))) setState(next);
                            } catch (err) {
                                alert((err as Error).message);
                            }
                        }}
                    />
                </label>
            </div>
            <p className="hint">
                {desktop
                    ? ui("Прогресс сохраняется на этом компьютере автоматически, с резервными копиями за последние дни; обновления приложения его не трогают. Файл — чтобы перенести прогресс на другой компьютер.")
                    : ui("Прогресс хранится в этом браузере. Файл — чтобы перенести его в другой браузер или на другой компьютер.")}
            </p>
        </div>
    );
}
