"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";

import { NETWORK_ERROR_MESSAGE } from "@/core/ui/action/network-error";
import { rereadPage } from "@/core/upload/sending";

/**
 * "Try again" where part of a page could not be read: the screen is read again in place. Without an answer
 * from MaxOff the page stays as it is, and the person is told.
 */
export function useReadAgain(): { pending: boolean; again: () => void } {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const again = () =>
    startTransition(async () => {
      const how = await rereadPage(() => startTransition(() => router.refresh()));
      if (how === "no-answer") toast.error(NETWORK_ERROR_MESSAGE);
    });
  return { pending, again };
}
