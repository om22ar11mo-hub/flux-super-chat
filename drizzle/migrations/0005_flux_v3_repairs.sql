-- FLUX v3 safe repairs: additive schema, RLS policies, and security-definer functions.
-- Expired statuses are hidden by RLS; no recurring cleanup job is needed.

-- 0) App columns used by messaging and status media.
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS reply_to uuid;
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS updated_at timestamptz;
ALTER TABLE public.communities ADD COLUMN IF NOT EXISTS conversation_id uuid REFERENCES public.conversations(id) ON DELETE SET NULL;
ALTER TABLE public.statuses ADD COLUMN IF NOT EXISTS media_path text;
ALTER TABLE public.statuses ADD COLUMN IF NOT EXISTS media_kind text;
ALTER TABLE public.statuses ADD COLUMN IF NOT EXISTS bg text;
CREATE INDEX IF NOT EXISTS statuses_expires_idx ON public.statuses(expires_at);

-- 0b) Valid default username for Google signups; do not derive privileges from metadata.
CREATE OR REPLACE FUNCTION public.create_flux_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  u text;
BEGIN
  u := lower(coalesce(new.raw_user_meta_data->>'username', ''));
  IF u !~ '^[a-z0-9_]{3,24}$' OR EXISTS (SELECT 1 FROM public.profiles WHERE username = u) THEN
    u := 'u_' || substr(replace(new.id::text, '-', ''), 1, 12);
  END IF;
  INSERT INTO public.profiles(id, username, display_name)
  VALUES (
    new.id,
    u,
    left(coalesce(nullif(new.raw_user_meta_data->>'display_name', ''), new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', ''), 100)
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN new;
END;
$$;
DROP TRIGGER IF EXISTS flux_profile_signup ON auth.users;
CREATE TRIGGER flux_profile_signup AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.create_flux_profile();

-- 1) Storage-object policies. Bucket records/settings are managed through Storage tools.
DROP POLICY IF EXISTS avatar_read ON storage.objects;
CREATE POLICY avatar_read ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'avatars');
DROP POLICY IF EXISTS avatar_upload ON storage.objects;
CREATE POLICY avatar_upload ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS attachment_read ON storage.objects;
CREATE POLICY attachment_read ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'attachments' AND public.flux_member(((storage.foldername(name))[1])::uuid));
DROP POLICY IF EXISTS attachment_upload ON storage.objects;
CREATE POLICY attachment_upload ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'attachments'
  AND public.flux_member(((storage.foldername(name))[1])::uuid)
  AND (storage.foldername(name))[2] = auth.uid()::text);

DROP POLICY IF EXISTS status_media_read ON storage.objects;
CREATE POLICY status_media_read ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'statuses');
DROP POLICY IF EXISTS status_media_upload ON storage.objects;
CREATE POLICY status_media_upload ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'statuses' AND (storage.foldername(name))[1] = auth.uid()::text);

-- 2) Conversation access: active and restricted members may read; active members alone may send.
CREATE OR REPLACE FUNCTION public.flux_member(cid uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.conversation_members
    WHERE conversation_id = cid AND user_id = auth.uid()
  ) AND EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND status IN ('active', 'restricted')
  )
$$;

CREATE OR REPLACE FUNCTION public.flux_channel_writer(cid uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT NOT EXISTS (
    SELECT 1 FROM public.communities
    WHERE conversation_id = cid AND kind = 'channel' AND owner_id <> auth.uid()
  )
$$;

DROP POLICY IF EXISTS messages_insert ON public.messages;
CREATE POLICY messages_insert ON public.messages FOR INSERT TO authenticated
WITH CHECK (
  public.flux_member(conversation_id)
  AND sender_id = auth.uid()
  AND public.flux_channel_writer(conversation_id)
  AND EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND status = 'active')
);

GRANT UPDATE(body) ON public.messages TO authenticated;
DROP POLICY IF EXISTS messages_update ON public.messages;
CREATE POLICY messages_update ON public.messages FOR UPDATE TO authenticated
USING (
  sender_id = auth.uid() AND deleted_at IS NULL AND kind = 'text'
  AND public.flux_member(conversation_id)
  AND EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND status = 'active')
)
WITH CHECK (
  sender_id = auth.uid() AND deleted_at IS NULL AND kind = 'text'
  AND public.flux_member(conversation_id)
  AND EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND status = 'active')
);

CREATE OR REPLACE FUNCTION public.flux_touch_message()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.body IS DISTINCT FROM OLD.body AND NEW.deleted_at IS NULL THEN
    NEW.updated_at := now();
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS messages_touch ON public.messages;
CREATE TRIGGER messages_touch BEFORE UPDATE ON public.messages
FOR EACH ROW EXECUTE FUNCTION public.flux_touch_message();

-- 3) Repair communities without conversations and reconnect their existing members.
-- Deterministic IDs keep this backfill repeatable and idempotent.
INSERT INTO public.conversations(id, title, kind, created_by)
SELECT md5('flux-community:' || c.id::text)::uuid, c.name, 'group', c.owner_id
FROM public.communities c
WHERE c.conversation_id IS NULL
ON CONFLICT (id) DO NOTHING;
UPDATE public.communities c
SET conversation_id = md5('flux-community:' || c.id::text)::uuid
WHERE c.conversation_id IS NULL
  AND EXISTS (SELECT 1 FROM public.conversations v WHERE v.id = md5('flux-community:' || c.id::text)::uuid);
INSERT INTO public.community_members(community_id, user_id)
SELECT id, owner_id FROM public.communities
ON CONFLICT DO NOTHING;
INSERT INTO public.conversation_members(conversation_id, user_id)
SELECT c.conversation_id, m.user_id
FROM public.community_members m
JOIN public.communities c ON c.id = m.community_id
WHERE c.conversation_id IS NOT NULL
ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION public.flux_join_community(comm uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  c public.communities;
  cid uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = auth.uid() AND status IN ('active', 'restricted')
  ) THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;
  SELECT * INTO c FROM public.communities WHERE id = comm AND status = 'active';
  IF c.id IS NULL THEN RAISE EXCEPTION 'المجتمع غير متاح'; END IF;
  cid := c.conversation_id;
  IF cid IS NULL THEN
    cid := md5('flux-community:' || c.id::text)::uuid;
    INSERT INTO public.conversations(id, title, kind, created_by)
    VALUES (cid, c.name, 'group', c.owner_id)
    ON CONFLICT (id) DO NOTHING;
    UPDATE public.communities SET conversation_id = cid WHERE id = comm AND conversation_id IS NULL;
    INSERT INTO public.conversation_members(conversation_id, user_id)
    VALUES (cid, c.owner_id) ON CONFLICT DO NOTHING;
  END IF;
  INSERT INTO public.community_members(community_id, user_id)
  VALUES (comm, auth.uid()) ON CONFLICT DO NOTHING;
  INSERT INTO public.conversation_members(conversation_id, user_id)
  VALUES (cid, auth.uid()) ON CONFLICT DO NOTHING;
  RETURN cid;
END;
$$;
REVOKE ALL ON FUNCTION public.flux_join_community(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.flux_join_community(uuid) TO authenticated;

-- 4) Stories expire from reads after 24 hours; owners do not retain access after expiry.
DROP POLICY IF EXISTS statuses_read ON public.statuses;
CREATE POLICY statuses_read ON public.statuses FOR SELECT TO authenticated
USING (expires_at > now());
ALTER TABLE public.statuses ALTER COLUMN expires_at SET DEFAULT now() + interval '24 hours';

DROP POLICY IF EXISTS views_read ON public.status_views;
CREATE POLICY views_read ON public.status_views FOR SELECT TO authenticated
USING (
  viewer_id = auth.uid()
  OR EXISTS (SELECT 1 FROM public.statuses s WHERE s.id = status_id AND s.user_id = auth.uid())
);
DROP POLICY IF EXISTS views_add ON public.status_views;
CREATE POLICY views_add ON public.status_views FOR INSERT TO authenticated
WITH CHECK (
  viewer_id = auth.uid()
  AND EXISTS (
    SELECT 1 FROM public.statuses s
    WHERE s.id = status_id AND s.user_id <> auth.uid() AND s.expires_at > now()
  )
);

-- 5) Private, per-user chat vault. User IDs intentionally have no auth.users foreign key.
CREATE TABLE IF NOT EXISTS public.chat_vault (
  user_id uuid PRIMARY KEY DEFAULT auth.uid() NOT NULL,
  salt text NOT NULL,
  hash text NOT NULL,
  iterations integer NOT NULL DEFAULT 150000,
  hidden uuid[] NOT NULL DEFAULT '{}',
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.chat_vault TO authenticated;
GRANT ALL ON public.chat_vault TO service_role;
ALTER TABLE public.chat_vault ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS vault_own ON public.chat_vault;
CREATE POLICY vault_own ON public.chat_vault FOR ALL TO authenticated
USING (user_id = auth.uid())
WITH CHECK (user_id = auth.uid());

-- 6) Live updates, ignoring tables already included in the publication.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['messages','statuses','status_views','conversation_members','message_reactions','friendships'] LOOP
    BEGIN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  END LOOP;
END;
$$;