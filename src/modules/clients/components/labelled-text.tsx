/** A long text on a client's About under its small label; nothing when it is empty. */
export function LabelledText({
  slot,
  label,
  text,
}: {
  slot: string;
  label: string;
  text: string | null;
}) {
  if (!text) return null;
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <p className="text-muted-foreground text-xs">{label}</p>
      <p data-slot={slot} className="break-words whitespace-pre-wrap">
        {text}
      </p>
    </div>
  );
}
