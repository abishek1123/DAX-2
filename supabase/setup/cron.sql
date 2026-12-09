-- dax: scheduled jobs. Run once in the Supabase SQL editor AFTER deploying the send-emails function.
-- 1) Database > Extensions: turn on pg_cron and pg_net.
-- 2) Replace the two values below (project URL and the CRON_SECRET you set on the function), then run this file.
-- Times are UTC: 02:30 UTC = 8:00 AM in India.

select vault.create_secret('https://akgrukwagtgfmlzcujxp.supabase.co/functions/v1/send-emails', 'send_emails_url');
select vault.create_secret('REPLACE-WITH-CRON_SECRET', 'cron_secret');

-- tasks due today/tomorrow: notify (and email) assignees, every hour
select cron.schedule('dax-deadlines', '5 * * * *', $$ select private.queue_deadline_reminders() $$);
-- "digest" people: one summary email at 7 PM India time
select cron.schedule('dax-daily-summary', '30 13 * * *', $$ select private.queue_daily_summaries() $$);
-- weekly digest: Monday 8 AM India time
select cron.schedule('dax-weekly-digest', '30 2 * * 1', $$ select private.queue_weekly_digests() $$);
-- send queued emails every 5 minutes, only when there is something to send
select cron.schedule('dax-send-emails', '*/5 * * * *', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'send_emails_url'),
    headers := jsonb_build_object('Content-Type', 'application/json',
                                  'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    body := '{}'::jsonb)
  where exists (select 1 from public.email_outbox where status = 'queued')
$$);
-- keep the outbox small: drop sent/failed rows after 30 days
select cron.schedule('dax-outbox-cleanup', '0 3 * * *', $$ delete from public.email_outbox where status in ('sent', 'failed', 'skipped') and created_at < now() - interval '30 days' $$);
-- recruitment drives: close the ones past their closing date, every 15 minutes
select cron.schedule('dax-close-drives', '*/15 * * * *', $$ select public.close_due_drives() $$);
-- voice calls: close call log rows left open by a crashed tab
select cron.schedule('dax-close-calls', '20 * * * *', $$ select public.close_stale_calls() $$);
