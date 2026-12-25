/**
 * 放在網址上的篩選條件：讀到的一定是最後選的那一組。
 * 換網址是低優先的更新，手機慢的時候會晚一點才生效；直接用 useSearchParams 接著改，連續選兩個條件時第二個會蓋掉第一個。
 */
import { useCallback, useRef, useState } from 'react';
import { useSearchParams, type NavigateOptions } from 'react-router';

export function useLatestParams(): [URLSearchParams, (change: (params: URLSearchParams) => URLSearchParams, options?: NavigateOptions) => void] {
  const [applied, setParams] = useSearchParams();
  const [ahead, setAhead] = useState<{ base: URLSearchParams; params: URLSearchParams } | null>(null);
  // 網址生效（或按了上一頁）之後 applied 會換一個物件，剛選的那一組就不再用。
  const params = ahead?.base === applied ? ahead.params : applied;
  const latest = useRef(params);
  latest.current = params;
  const change = useCallback(
    (edit: (params: URLSearchParams) => URLSearchParams, options?: NavigateOptions) => {
      const next = edit(new URLSearchParams(latest.current));
      latest.current = next;
      setAhead({ base: applied, params: next });
      setParams(next, { replace: true, ...options });
    },
    [applied, setParams],
  );
  return [params, change];
}
