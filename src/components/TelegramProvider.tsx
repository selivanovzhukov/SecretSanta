"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { detectPlatform, getTelegramWebApp } from "@/lib/platform";

export function TelegramProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const initialStartParamHandledRef = useRef(false);
  const visitedPathsRef = useRef<string[]>([]);

  // Handle Telegram deep-link (?startapp=<slug>) strictly once on initial app launch,
  // so navigating back to "/" inside the app never traps the user in a redirect loop.
  useEffect(() => {
    if (initialStartParamHandledRef.current) return;
    initialStartParamHandledRef.current = true;

    const platform = detectPlatform();
    if (
      pathname === "/" &&
      platform.startParam &&
      /^[a-z0-9-]+$/i.test(platform.startParam)
    ) {
      router.replace(`/event/${platform.startParam}`);
    }
  }, [pathname, router]);

  // Track in-app navigation history and wire Telegram's native BackButton
  useEffect(() => {
    const history = visitedPathsRef.current;
    if (history[history.length - 1] !== pathname) {
      history.push(pathname);
    }

    const tg = getTelegramWebApp();
    const backButton = tg?.BackButton;
    if (!backButton) return;

    if (pathname === "/") {
      backButton.hide?.();
      return;
    }

    const handleBack = () => {
      if (pathname.endsWith("/admin") && visitedPathsRef.current.length > 1) {
        visitedPathsRef.current.pop();
        router.back();
        return;
      }
      router.push("/");
    };

    backButton.show?.();
    backButton.onClick?.(handleBack);

    return () => {
      backButton.offClick?.(handleBack);
    };
  }, [pathname, router]);

  return <>{children}</>;
}
