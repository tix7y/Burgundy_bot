# Burgundy Bot

Telegram bot: [@Burgundymark_bot](https://t.me/Burgundymark_bot)

## Features

- `/start` welcome flow and main menu
- Telegram Mini App launch button (shown after `MINI_APP_URL` is configured)
- Automatic language selection from Telegram's `language_code`
- 20 supported languages, with English fallback
- Optional manual language override
- Admin-only `/admin` statistics and recent-user view
- Telegram user registry in Supabase

Language is selected from the Telegram account language, not inferred from IP geolocation. This is more reliable and respects the language selected by the user. The same locale should be used by the Mini App via Telegram WebApp user data.

## Environment variables

Configure these in Vercel (never commit secrets):

- `TELEGRAM_BOT_TOKEN` — token from @BotFather
- `TELEGRAM_WEBHOOK_SECRET` — random secret used to validate Telegram webhook requests
- `SUPABASE_URL` — dedicated Burgundy Supabase project URL
- `SUPABASE_SERVICE_ROLE_KEY` — server-only Supabase service role key
- `ADMIN_TELEGRAM_ID` — owner Telegram numeric ID
- `MINI_APP_URL` — deployed Mini App URL

## Database

Apply `supabase/schema.sql` to the dedicated Burgundy Supabase project. RLS is enabled and all client-role access is revoked; the service role key is used only by the server-side webhook.

## Deploy

1. Import this repository into Vercel.
2. Add the environment variables above.
3. Deploy.
4. Set the Telegram webhook to `https://<your-vercel-domain>/api/webhook` using Telegram's `setWebhook` API and the same `secret_token` value as `TELEGRAM_WEBHOOK_SECRET`.
5. Set `MINI_APP_URL` to the deployed Mini App URL and redeploy.

The Mini App must validate Telegram `initData` on the server before trusting the user identity. Never trust `initDataUnsafe` or a user ID sent by the browser.
