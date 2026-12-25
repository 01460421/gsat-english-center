/** 一個單元在國文專區裡的各類內容，一類一列（單元頁與單元複習頁共用）。 */
import { Row } from '../../components/ui/Card';
import { KIND_INFO, type LibraryKind } from './kinds';

export function UnitRows({ unit, kinds, state }: { unit: string; kinds: Partial<Record<string, number>>; /** 給清單的返回連結（lib/origin.ts）。 */ state?: unknown }) {
  return (Object.keys(KIND_INFO) as LibraryKind[]).flatMap((k) => (kinds[k] ? [<Row key={k} to={`/zh/${k}?unit=${unit}`} state={state} title={KIND_INFO[k].name} note={KIND_INFO[k].note} end={`${kinds[k]} ${KIND_INFO[k].unit}`} />] : []));
}
