-- Healthspan: server-side limits on the attachments bucket (finding bucket-no-limits).
-- The app only ever uploads JPEG (photos are re-encoded on the phone) and PDF, at most 20 MB (platform.js upload,
-- flying-pig.html addFiles). Until now only the phone checked that; a signed-in session could store anything.
-- Guarded: it changes only the attachments bucket, only when its limits differ, and is safe to run twice.
-- Not applied yet: the owner runs it in the SQL editor, then supabase/tests/hardening_check.sql.
update storage.buckets
   set file_size_limit = 20971520,
       allowed_mime_types = array['image/jpeg', 'application/pdf']
 where id = 'attachments'
   and (file_size_limit is distinct from 20971520
        or allowed_mime_types is distinct from array['image/jpeg', 'application/pdf']);
