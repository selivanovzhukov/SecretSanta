"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { detectPlatform } from "@/lib/platform";

export function TelegramProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    const platform = detectPlatform();
    if (
      pathname === "/" &&
      platform.startParam &&
      /^[a-z0-9-]+$/i.test(platform.startParam)
    ) {
      router.replace(`/event/${platform.startParam}`);
    }
  }, [pathname, router]);

  return <>{children}</>;
}
