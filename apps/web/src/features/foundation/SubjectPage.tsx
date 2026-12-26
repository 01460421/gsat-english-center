/** 一科的能力清單（/foundation/:subject）：進度兩句、下一步、全部能力。什麼都打得開。 */
import { isFoundationSubject, type FoundationSubject, type SkillStatus } from '@gsat/shared/foundation';
import { statusOf } from '@gsat/shared/foundation/engine';
import { use } from 'react';
import { Link, useParams } from 'react-router';
import { btn, buttonRowCls } from '../../components/ui/buttons';
import { Row, Rows, Section } from '../../components/ui/Card';
import { Disclosure } from '../../components/ui/Disclosure';
import { FoundationShell, StatusBadge, SubHeader } from './components/Shell';
import { loadMap, skillPath, subjectName, type SkillMap } from './data';
import { firstGap, nameList, nextFor, pendingCheck } from './next';
import { Missing } from './SkillPage';
import { useFoundation, type FoundationState } from './store';
import { isSolid, isSure, SURE_NOTE } from './words';

export default function SubjectPage() {
  const { subject = '' } = useParams();
  if (!isFoundationSubject(subject)) return <Missing />;
  return (
    <FoundationShell key={subject}>
      <Body subject={subject} />
    </FoundationShell>
  );
}

/** 進度的一句話。熟了不到 3 個時不寫數字後面的分母。 */
export function progressLine(map: SkillMap, rows: FoundationState['rows'], subjects: readonly FoundationSubject[]): string {
  const names = (want: (s: SkillStatus) => boolean): string[] => [...map.skills.values()].filter((s) => subjects.includes(s.subject) && want(statusOf(rows.get(s.id)))).map((s) => s.name);
  const solid = names(isSolid);
  const today = names((s) => s === 'today');
  const sure = names(isSure);
  const parts = [
    ...(solid.length >= 3 ? [`熟了 ${solid.length} 個`] : solid.length > 0 ? [`熟了：${nameList(solid)}`] : []),
    ...(today.length > 0 ? [today.length <= 3 ? `最近學起來：${nameList(today)}` : `最近學起來 ${today.length} 個`] : []),
    ...(sure.length > 0 ? [`找起點時會的 ${sure.length} 個，之後再確認`] : []),
  ];
  return parts.length > 0 ? `${parts.join('。')}。` : '';
}

function Body({ subject }: { subject: FoundationSubject }) {
  const map = use(loadMap('map'));
  const state = useFoundation();
  const info = map.index.subjects.find((s) => s.subject === subject);
  const name = subjectName(subject);
  if (!info)
    return (
      <>
        <SubHeader back={{ to: '/foundation', label: '基礎能力' }} title={`${name}的基礎能力`} docTitle={`${name}的基礎能力`} />
        <p>這一科的內容還在準備。單元複習已經可以用。</p>
        <Link to="/review" className={btn('primary', 'md', 'mt-4')}>
          到單元複習
        </Link>
      </>
    );
  const next = nextFor(map, state.rows, subject);
  const gap = firstGap(map, state.rows, subject);
  const pending = pendingCheck(map);
  const half = pending?.subject === subject ? pending : null;
  const seen = info.groups.some((g) => g.skills.some((k) => state.rows.has(k.id)));
  const optional = info.routes.filter((r) => r.optional);
  const line = progressLine(map, state.rows, [subject]);
  const canCheck = info.routes.some((r) => !r.optional);
  return (
    <div className="space-y-6">
      <SubHeader back={{ to: '/foundation', label: '基礎能力' }} title={`${name}的基礎能力`} docTitle={`${name}的基礎能力`}>
        {line && <p className="mt-1 text-muted">{line}</p>}
      </SubHeader>
      <div className={buttonRowCls}>
        {half && (
          <Link to={half.to} className={btn('primary', 'lg')}>
            接著找起點，第 {half.at} 題
          </Link>
        )}
        {!seen && canCheck && !half ? (
          <Link to={`/foundation/check/${subject}`} className={btn('primary', 'lg')}>
            找適合開始的地方
          </Link>
        ) : (
          next && (
            <Link to={skillPath(next.id)} className={btn(half ? 'secondary' : 'primary', 'lg')}>
              下一步：{next.name}
            </Link>
          )
        )}
        {seen && canCheck && !half && (
          <Link to={`/foundation/check/${subject}?new=1`} className={btn('secondary', 'lg')}>
            再找一次起點
          </Link>
        )}
      </div>
      {next?.subject === 'common' && subject !== 'common' && <p className="max-w-3xl text-meta text-muted">「{next.name}」是每一科都會用到的讀題能力，所以也排在這裡。</p>}
      <div>
        {info.groups.map((g) => {
          // 一科有二三十個能力：先打開現在用得到的那幾組，其他的收著，標題寫幾個、熟了幾個，和下面每一列的標記同一套算法。
          const on = !seen || g.skills.some((k) => k.id === next?.id || ['gap', 'learning', 'ready'].includes(statusOf(state.rows.get(k.id))));
          const all = g.skills.map((k) => statusOf(state.rows.get(k.id)));
          const [ok, sure] = [all.filter(isSolid).length, all.filter(isSure).length];
          return (
            <Disclosure
              key={g.name}
              open={on}
              className="border-t border-line"
              summary={
                <span>
                  <span className="text-card font-bold">{g.name}</span>
                  <span className="ml-2 text-meta font-normal text-muted">
                    {g.skills.length} 個{ok > 0 && `，熟了 ${ok} 個`}
                    {sure > 0 && `，${sure} 個之後確認`}
                  </span>
                </span>
              }
            >
              <Rows className="pb-4">
                {g.skills.map((k) => (
                  <Row key={k.id} to={skillPath(k.id)} title={k.name} note={isSure(statusOf(state.rows.get(k.id))) ? SURE_NOTE : <span className="max-sm:hidden">{k.goal}</span>} end={<StatusBadge status={statusOf(state.rows.get(k.id))} later={k.id !== gap} />} />
                ))}
              </Rows>
            </Disclosure>
          );
        })}
      </div>
      {optional.length > 0 && (
        <Section title="想看看別塊會不會" note="每一塊最多 6 題。">
          <Rows>
            {optional.map((r) => (
              <Row key={r.name} to={`/foundation/check/${subject}?route=${encodeURIComponent(r.name)}`} title={r.name} />
            ))}
          </Rows>
        </Section>
      )}
      {subject === 'zh' && (
        <Section title="接著練">
          <Rows>
            <Row to="/zh" title="國文專區" note="讀文言文、詩詞與現代文，練成語與字詞" />
            <Row to="/review?s=zh" title="國文的單元複習" note="重點、例題與分級小測" />
          </Rows>
        </Section>
      )}
    </div>
  );
}
