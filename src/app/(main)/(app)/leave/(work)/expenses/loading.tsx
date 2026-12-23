import { OwnClaimsListSkeleton } from "@/modules/expenses";

/** The Expenses view under the layout's header and tabs (which stay painted): the claims in their groups. */
export default function Loading() {
  return <OwnClaimsListSkeleton />;
}
