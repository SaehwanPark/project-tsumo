import { getCharacterMeta } from './ability-labels';
import { originals, schools, type Lineup } from './rosters';

interface PickerProps {
  readonly saki: boolean;
  readonly lineup: Lineup;
  readonly onChange: (lineup: Lineup) => void;
}

export function CharacterPicker({ saki, lineup, onChange }: PickerProps) {
  const [player, right, across, left] = lineup;
  const school = schools.find(group => group.ids.includes(player));
  const groups = saki ? schools : [{ name: '기타', ids: originals }];
  const selected = getCharacterMeta(player);
  return (
    <div className="option-group picker">
      <div className="school-row">
        <span className="option-label">내 캐릭터 · {saki ? '43명' : '4명'}</span>
        {saki && (
          <select aria-label="학교 선택" value={school?.name} onChange={event => {
            const first = schools.find(group => group.name === event.target.value)?.ids[0];
            if (first) onChange([first, right, across, left]);
          }}>
            {schools.map(group => (
              <option key={group.name} value={group.name}>{group.name} ({group.ids.length}명)</option>
            ))}
          </select>
        )}
      </div>
      <div className="mode-buttons character-list">
        {(school?.ids ?? originals).map(id => (
          <button type="button" key={id} aria-pressed={player === id}
            className={player === id ? 'btn btn-primary' : 'btn'}
            onClick={() => onChange([id, right, across, left])}>
            {getCharacterMeta(id).name}
          </button>
        ))}
      </div>
      <p aria-live="polite"><strong>{selected.name}</strong> {selected.summary}</p>
      <details>
        <summary>CPU 캐릭터 설정 · 중복 가능</summary>
        {([1, 2, 3] as const).map(seat => (
          <label key={seat}>CPU {seat}
            <select aria-label={`CPU ${seat}`} value={lineup[seat]} onChange={event => {
              const id = event.target.value;
              if (!groups.some(group => group.ids.some(candidate => candidate === id))) return;
              const next: [string, string, string, string] = [...lineup];
              next[seat] = id;
              onChange(next);
            }}>
              {groups.map(group => (
                <optgroup key={group.name} label={group.name}>
                  {group.ids.map(id => <option key={id} value={id}>{getCharacterMeta(id).name}</option>)}
                </optgroup>
              ))}
            </select>
          </label>
        ))}
      </details>
    </div>
  );
}
