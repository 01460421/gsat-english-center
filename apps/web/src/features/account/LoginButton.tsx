/**
 * 版面上的登入連結與帳號選單共用的小函式（畫面在 components/nav/AccountMenu.tsx）。負責：前端帳號 W1。
 */
import type { MeResponseSignedIn } from '@gsat/shared';
import type { Location } from 'react-router';

/** 登入後要回到的路徑：目前頁面，但拿掉 /account 的 auth_error（登入成功回來後不要再顯示上次的錯誤）。 */
export function loginNext(location: Pick<Location, 'pathname' | 'search'>): string {
  const params = new URLSearchParams(location.search);
  params.delete('auth_error');
  const search = params.toString();
  return location.pathname + (search ? `?${search}` : '');
}

/** 暱稱（沒設時顯示「我的帳號」）。 */
export function displayNameOf(me: MeResponseSignedIn): string {
  return me.user.display_name?.trim() || '我的帳號';
}
