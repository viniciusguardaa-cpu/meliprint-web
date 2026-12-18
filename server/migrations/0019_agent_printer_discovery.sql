ALTER TABLE "auto_print_config"
  ADD COLUMN IF NOT EXISTS "printer_discovery" JSONB;
