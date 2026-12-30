const dotenv = require("dotenv");
dotenv.config();

const config = {
  port: Number(process.env.PORT || 5000),
  nodeEnv: process.env.NODE_ENV || "development",
  corsOrigin: process.env.CORS_ORIGIN || "*",
  supabaseUrl: process.env.SUPABASE_URL || "",
  supabasePublishableKey:
    process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY || "",
  supabaseServiceRoleKey:
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || "",
  supabaseJwksUrl: process.env.SUPABASE_JWKS_URL || "",
  mlServiceUrl: (process.env.ML_SERVICE_URL || "http://localhost:8000").replace(/\/+$/, ""),
  clusterRadiusMeters: Number(process.env.CLUSTER_RADIUS_METERS || 10),
  autoRepairSmoothPasses: Number(process.env.AUTO_REPAIR_SMOOTH_PASSES || 5),
  autoRemoveFakeVotes: Number(process.env.AUTO_REMOVE_FAKE_VOTES || 3),
  retrainThreshold: Number(process.env.RETRAIN_THRESHOLD || 5),
};

const isMaskedOrPlaceholder = (val) =>
  !val ||
  val.includes("your-project-ref") ||
  val.includes("your-supabase") ||
  val.includes("••");

config.useSupabase = Boolean(
  config.supabaseUrl &&
    config.supabaseServiceRoleKey &&
    !isMaskedOrPlaceholder(config.supabaseUrl) &&
    !isMaskedOrPlaceholder(config.supabaseServiceRoleKey)
);

module.exports = config;
