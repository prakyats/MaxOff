import { Skeleton } from "@/core/ui/primitives/skeleton";

/**
 * While the page reads what the sign-in owes: the code step's shape (`SecondStepForm`), the one most
 * sign-ins see: its heading and line, the box, the button and the two quiet ones under it. No words: a first
 * set-up is not a code yet. Screen readers hear "Loading".
 */
export default function Loading() {
  return (
    <div data-slot="second-step-loading" aria-busy="true" className="flex flex-col gap-5">
      <span className="sr-only" role="status">
        Loading
      </span>
      <Skeleton className="my-1 h-5 w-36" />
      <div className="flex flex-col gap-3">
        <Skeleton className="-mt-3.5 mb-0.5 h-4 w-48" />
        <Skeleton className="h-12 w-full rounded-lg" />
      </div>
      <div className="flex flex-col gap-1">
        <Skeleton className="h-11 w-full rounded-lg md:h-(--button-h)" />
        <span className="flex h-11 items-center justify-center md:h-(--button-h)">
          <Skeleton className="h-4 w-32" />
        </span>
        <span className="flex h-11 items-center justify-center md:h-(--button-h)">
          <Skeleton className="h-4 w-16" />
        </span>
      </div>
    </div>
  );
}
