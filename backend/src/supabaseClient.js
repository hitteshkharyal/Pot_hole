const { createClient } = require("@supabase/supabase-js");
const config = require("./config");

let supabase = null;

if (config.useSupabase) {
  supabase = createClient(config.supabaseUrl, config.supabaseServiceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

module.exports = { supabase, useSupabase: config.useSupabase };
