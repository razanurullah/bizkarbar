/* BizKarbar — public configuration.
 * Same Supabase project as POS (free plan 2-project limit); BizKarbar
 * tables are bk_* and never touch pos_* / Money data.
 * Fill SUPABASE_ANON_KEY at deploy (Dashboard > Settings > API).
 * The anon/publishable key is safe in browser code: RLS in schema.sql
 * decides access. NEVER put service-role key or passwords here.
 * While the key is the placeholder, the app runs in local demo mode
 * (data in this browser only) so every screen can be checked. */
window.APP_CONFIG = {
  SUPABASE_URL: "https://zkaurdvmcsbduvcvfnny.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_-0IvbmXogyo5P73yxY3KPg_042tkVcn",
  APP_NAME: "BizKarbar",
  APP_NAME_BN: "বিজকারবার"
};
