-- Expired story media must not remain accessible through private storage URLs.
DROP POLICY IF EXISTS status_media_read ON storage.objects;
CREATE POLICY status_media_read ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'statuses'
  AND EXISTS (
    SELECT 1
    FROM public.statuses s
    WHERE s.media_path = name
      AND s.expires_at > now()
  )
);