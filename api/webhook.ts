import type { IncomingMessage, ServerResponse } from "node:http";
import { Bot, InlineKeyboard, webhookCallback } from "grammy";
import { createClient } from "@supabase/supabase-js";
import { languageLabel, resolveLanguage, supportedLanguages, t, type Language } from "../src/i18n.js";

const token = process.env.TELEGRAM_BOT_TOKEN;
const webhookSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
const supabaseUrl = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const adminId = process.env.ADMIN_TELEGRAM_ID;
const miniAppUrl = process.env.MINI_APP_URL;

if (!token || !webhookSecret || !supabaseUrl || !serviceKey || !adminId) {
  throw new Error("Missing required environment variables for Burgundy Bot.");
}

const bot = new Bot(token);
const db = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

async function saveUser(user: { id: number; username?: string; first_name: string; language_code?: string }) {
  const { data: existing } = await db.from("telegram_users")
    .select("language_override").eq("telegram_id", user.id).maybeSingle();

  const language = existing?.language_override
    ? resolveLanguage(existing.language_override)
    : resolveLanguage(user.language_code);

  const { error } = await db.from("telegram_users").upsert({
    telegram_id: user.id,
    username: user.username ?? null,
    first_name: user.first_name,
    telegram_language_code: user.language_code ?? null,
    language_code: language,
    last_seen_at: new Date().toISOString()
  }, { onConflict: "telegram_id" });

  if (error) console.error("Could not save Telegram user:", error.message);
  return language;
}

function mainKeyboard(language: Language) {
  const keyboard = new InlineKeyboard();
  if (miniAppUrl) keyboard.webApp(t(language, "open_app"), miniAppUrl);
  keyboard.row().text(t(language, "language"), "choose_language");
  return keyboard;
}

function languageKeyboard() {
  const keyboard = new InlineKeyboard();
  for (let i = 0; i < supportedLanguages.length; i += 2) {
    const first = supportedLanguages[i];
    const second = supportedLanguages[i + 1];
    keyboard.text(languageLabel(first), `lang:${first}`);
    if (second) keyboard.text(languageLabel(second), `lang:${second}`);
    keyboard.row();
  }
  return keyboard;
}

async function configureBotCommands() {
  if (!miniAppUrl) return;
  const publicCommands = [
    { command: "start", description: "Start Redmark" },
    { command: "app", description: "Open Redmark Mini App" },
    { command: "help", description: "Help and instructions" },
    { command: "language", description: "Change language" }
  ];
  try {
    await bot.api.setMyCommands(publicCommands, { scope: { type: "default" } });
    await bot.api.setMyCommands(
      [...publicCommands, { command: "admin", description: "Admin panel" }],
      { scope: { type: "chat", chat_id: Number(adminId) } }
    );
    await bot.api.setChatMenuButton({
      menu_button: {
        type: "web_app",
        text: "Open Redmark",
        web_app: { url: miniAppUrl }
      }
    });
  } catch (error) {
    console.error("Could not configure Telegram bot commands/menu:", error);
  }
}

bot.command("start", async (ctx) => {
  if (!ctx.from) return;
  const language = await saveUser(ctx.from);
  await ctx.reply(t(language, "welcome"), { reply_markup: mainKeyboard(language) });
});

bot.command("app", async (ctx) => {
  if (!ctx.from) return;
  await configureBotCommands();
  const language = await saveUser(ctx.from);
  await ctx.reply(t(language, "welcome"), { reply_markup: mainKeyboard(language) });
});

bot.command("help", async (ctx) => {
  const language = ctx.from ? await saveUser(ctx.from) : "en";
  await ctx.reply(t(language, "help"));
});

bot.command("language", async (ctx) => {
  const language = ctx.from ? await saveUser(ctx.from) : "en";
  await ctx.reply(t(language, "choose_language"), { reply_markup: languageKeyboard() });
});

bot.callbackQuery("choose_language", async (ctx) => {
  const language = ctx.from ? await saveUser(ctx.from) : "en";
  await ctx.answerCallbackQuery();
  await ctx.reply(t(language, "choose_language"), { reply_markup: languageKeyboard() });
});

bot.callbackQuery(/^lang:(.+)$/, async (ctx) => {
  if (!ctx.from) return;
  const requested = resolveLanguage(ctx.match[1]);
  const { error } = await db.from("telegram_users").upsert({
    telegram_id: ctx.from.id,
    username: ctx.from.username ?? null,
    first_name: ctx.from.first_name,
    telegram_language_code: ctx.from.language_code ?? null,
    language_code: requested,
    language_override: requested,
    last_seen_at: new Date().toISOString()
  }, { onConflict: "telegram_id" });
  await ctx.answerCallbackQuery({ text: error ? "Error" : t(requested, "language_saved") });
  if (!error) await ctx.reply(t(requested, "welcome"), { reply_markup: mainKeyboard(requested) });
});

bot.command("admin", async (ctx) => {
  if (!ctx.from || String(ctx.from.id) !== adminId) {
    const language = ctx.from ? await saveUser(ctx.from) : "en";
    await ctx.reply(t(language, "admin_denied"));
    return;
  }

  const language = await saveUser(ctx.from);
  const [{ count: total }, { data: recent }] = await Promise.all([
    db.from("telegram_users").select("*", { count: "exact", head: true }),
    db.from("telegram_users").select("telegram_id, username, first_name, language_code, last_seen_at")
      .order("last_seen_at", { ascending: false }).limit(10)
  ]);

  const lines = (recent ?? []).map((user, index) =>
    `${index + 1}. ${user.first_name} ${user.username ? "(@" + user.username + ")" : ""} — ${user.language_code}`
  );
  await ctx.reply(
    `🛠 ${t(language, "admin")}\n\n${t(language, "users")}: ${total ?? 0}\n\n${t(language, "admin_recent")}\n${lines.join("\n") || "—"}`,
    { reply_markup: new InlineKeyboard().text(t(language, "refresh"), "admin:refresh") }
  );
});

bot.callbackQuery("admin:refresh", async (ctx) => {
  const language = await saveUser(ctx.from);
  if (String(ctx.from.id) !== adminId) {
    await ctx.answerCallbackQuery({ text: t(language, "access_denied"), show_alert: true });
    return;
  }
  const [{ count: total }, { data: recent }] = await Promise.all([
    db.from("telegram_users").select("*", { count: "exact", head: true }),
    db.from("telegram_users").select("telegram_id, username, first_name, language_code, last_seen_at")
      .order("last_seen_at", { ascending: false }).limit(10)
  ]);
  const lines = (recent ?? []).map((user, index) =>
    `${index + 1}. ${user.first_name} ${user.username ? "(@" + user.username + ")" : ""} — ${user.language_code}`
  );
  await ctx.editMessageText(
    `🛠 ${t(language, "admin")}\n\n${t(language, "users")}: ${total ?? 0}\n\n${t(language, "admin_recent")}\n${lines.join("\n") || "—"}`,
    { reply_markup: new InlineKeyboard().text(t(language, "refresh"), "admin:refresh") }
  );
  await ctx.answerCallbackQuery(t(language, "updated"));
});

bot.catch((error) => console.error("Telegram update error:", error));

const handleUpdate = webhookCallback(bot, "https", { onTimeout: "return" });

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== "POST") { res.statusCode = 405; return res.end("Method Not Allowed"); }
  if (req.headers["x-telegram-bot-api-secret-token"] !== webhookSecret) {
    res.statusCode = 401;
    return res.end("Unauthorized");
  }
  try {
    await handleUpdate(req, res);
  } catch (error) {
    console.error("Webhook failed:", error);
    if (!res.headersSent) { res.statusCode = 500; res.end("Webhook error"); }
  }
}