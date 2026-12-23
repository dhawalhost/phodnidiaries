ALTER TABLE imports DROP CONSTRAINT IF EXISTS imports_source_type_check;
ALTER TABLE imports
  ADD CONSTRAINT imports_source_type_check
  CHECK (source_type IN ('text', 'photo', 'website', 'video', 'json'));
