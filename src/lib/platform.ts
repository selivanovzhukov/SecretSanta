export type PlatformKind = "web" | "telegram";

export interface PlatformContext {
  kind: PlatformKind;
  initData?: string;
  startParam?: string;
}

export interface TelegramBackButtonLike {
  show?: () => void;
  hide?: () => void;
  onClick?: (cb: () => void) => void;
  offClick?: (cb: () => void) => void;
}

export interface TelegramWebAppLike {
  initData?: string;
  initDataUnsafe?: {
    start_param?: string;
    user?: {
      id?: number;
      first_name?: string;
      last_name?: string;
    };
  };
  BackButton?: TelegramBackButtonLike;
  ready?: () => void;
  expand?: () => void;
}

export function getTelegramWebApp(): TelegramWebAppLike | undefined {
  if (typeof window === "undefined") {
    return undefined;
  }
  return (
    window as unknown as {
      Telegram?: {
        WebApp?: TelegramWebAppLike;
      };
    }
  ).Telegram?.WebApp;
}

/**
 * Detects whether the app is running inside a Telegram Mini App WebView
 * or as a standard web application.
 */
export function detectPlatform(): PlatformContext {
  if (typeof window === "undefined") {
    return { kind: "web" };
  }

  const tg = getTelegramWebApp();

  const urlParams = new URLSearchParams(window.location.search);
  const queryStartParam = urlParams.get("tgWebAppStartParam") || undefined;

  if (tg && (tg.initData || tg.initDataUnsafe?.user || queryStartParam)) {
    tg.ready?.();
    tg.expand?.();
    return {
      kind: "telegram",
      initData: tg.initData || undefined,
      startParam: tg.initDataUnsafe?.start_param || queryStartParam,
    };
  }

  return { kind: "web", startParam: queryStartParam };
}
