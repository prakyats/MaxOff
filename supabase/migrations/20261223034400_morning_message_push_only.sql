-- The Owner's 08:00 IST morning message is a push only (owner, 23 Dec 2026: "Only the notification"; WORKFLOWS §9
-- "The morning message"). His weekly summary keeps its email, and no other kind changes.
--
-- One flag decides which kinds are always emailed: notification_kinds.always_email, read by public.email_claim when
-- it queues the emails of the last 24 hours. Off for this kind, it queues none: not for the next message, not for
-- one written before this was applied, and not for an Owner with no phone to push to (the kind is not actionable,
-- so it has no email fallback either). public.digest_daily is untouched: the same words, one push a day.
--
-- An email already waiting for another try goes out without the flag being asked again, so one still waiting is
-- closed here, as the dispatcher records an email it gives up on. The claim's own lock is taken first: no run is half
-- way through queueing one while this happens.
--
-- Expand-only (ARCHITECTURE §18): one row's flag and words, and the queue's own state; nothing is dropped, no
-- function is replaced, and the released code reads both when it runs.

do $$
begin
  perform pg_advisory_xact_lock(hashtext('public.email_claim'));

  update public.notification_kinds
  set always_email = false,
      description = 'The Owner''s morning message at 08:00 IST (push only): the decisions that wait, who is behind, one line on yesterday.'
  where kind = 'owner_digest';

  perform public.email_record(d.id, 'failed', 'push_only')
  from public.notification_deliveries d
  join public.notifications n on n.id = d.notification_id
  where n.kind = 'owner_digest' and d.channel = 'email' and d.state = 'queued';
end;
$$;
