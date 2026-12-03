DROP POLICY IF EXISTS status_media_read ON storage.objects;
CREATE POLICY status_media_read ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'statuses'
  AND EXISTS (
    SELECT 1
    FROM public.statuses s
    WHERE (s.media_path = objects.name OR s.music_ref = objects.name)
      AND s.expires_at > now()
  )
);