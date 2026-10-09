CREATE OR REPLACE FUNCTION public.flux_new_public_id() RETURNS text LANGUAGE plpgsql VOLATILE SET search_path=public AS $$ DECLARE v text; BEGIN LOOP v := (10000000 + floor(random()*90000000))::bigint::text; EXIT WHEN NOT EXISTS(SELECT 1 FROM public.profiles WHERE public_id=v); END LOOP; RETURN v; END $$;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS public_id text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS bio text NOT NULL DEFAULT '';
UPDATE public.profiles SET public_id = public.flux_new_public_id() WHERE public_id IS NULL;
ALTER TABLE public.profiles ALTER COLUMN public_id SET DEFAULT public.flux_new_public_id();
ALTER TABLE public.profiles ALTER COLUMN public_id SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS profiles_public_id_key ON public.profiles(public_id);
GRANT UPDATE(bio) ON public.profiles TO authenticated;

CREATE TABLE public.friendships (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), requester_id uuid NOT NULL DEFAULT auth.uid(), addressee_id uuid NOT NULL, status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted')), created_at timestamptz NOT NULL DEFAULT now(), CHECK (requester_id <> addressee_id));
CREATE UNIQUE INDEX friendships_pair ON public.friendships (least(requester_id,addressee_id), greatest(requester_id,addressee_id));
GRANT SELECT, DELETE ON public.friendships TO authenticated; GRANT UPDATE(status) ON public.friendships TO authenticated; GRANT ALL ON public.friendships TO service_role;
ALTER TABLE public.friendships ENABLE ROW LEVEL SECURITY;
CREATE POLICY friendships_read ON public.friendships FOR SELECT TO authenticated USING (auth.uid() IN (requester_id, addressee_id));
CREATE POLICY friendships_accept ON public.friendships FOR UPDATE TO authenticated USING (addressee_id = auth.uid()) WITH CHECK (addressee_id = auth.uid() AND status='accepted');
CREATE POLICY friendships_remove ON public.friendships FOR DELETE TO authenticated USING (auth.uid() IN (requester_id, addressee_id));
ALTER PUBLICATION supabase_realtime ADD TABLE public.friendships;

CREATE FUNCTION public.flux_add_friend(handle text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE target uuid; existing public.friendships; h text := lower(trim(both '@' from trim(handle))); BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;
 SELECT id INTO target FROM public.profiles WHERE (username = h OR public_id = h) AND status='active' LIMIT 1;
 IF target IS NULL THEN RAISE EXCEPTION 'لا يوجد مستخدم بهذا الاسم أو المعرّف'; END IF;
 IF target = auth.uid() THEN RAISE EXCEPTION 'لا يمكنك إضافة نفسك'; END IF;
 SELECT * INTO existing FROM public.friendships WHERE least(requester_id,addressee_id)=least(auth.uid(),target) AND greatest(requester_id,addressee_id)=greatest(auth.uid(),target);
 IF existing.id IS NOT NULL THEN
   IF existing.status='pending' AND existing.addressee_id=auth.uid() THEN UPDATE public.friendships SET status='accepted' WHERE id=existing.id; END IF;
   RETURN target; END IF;
 INSERT INTO public.friendships(requester_id, addressee_id) VALUES (auth.uid(), target);
 RETURN target; END $$;
REVOKE ALL ON FUNCTION public.flux_add_friend(text) FROM PUBLIC; GRANT EXECUTE ON FUNCTION public.flux_add_friend(text) TO authenticated;

CREATE FUNCTION public.flux_create_group(group_title text, members uuid[]) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE cid uuid; m uuid; BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;
 IF length(trim(group_title)) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'اسم المجموعة غير صالح'; END IF;
 INSERT INTO public.conversations(title, kind, created_by) VALUES (trim(group_title), 'group', auth.uid()) RETURNING id INTO cid;
 INSERT INTO public.conversation_members(conversation_id, user_id) VALUES (cid, auth.uid());
 FOREACH m IN ARRAY coalesce(members, '{}') LOOP
   IF m <> auth.uid() AND EXISTS(SELECT 1 FROM public.friendships WHERE status='accepted' AND auth.uid() IN (requester_id,addressee_id) AND m IN (requester_id,addressee_id)) THEN
     INSERT INTO public.conversation_members(conversation_id, user_id) VALUES (cid, m) ON CONFLICT DO NOTHING; END IF;
 END LOOP; RETURN cid; END $$;
REVOKE ALL ON FUNCTION public.flux_create_group(text, uuid[]) FROM PUBLIC; GRANT EXECUTE ON FUNCTION public.flux_create_group(text, uuid[]) TO authenticated;

ALTER TABLE public.communities ADD COLUMN IF NOT EXISTS conversation_id uuid REFERENCES public.conversations(id) ON DELETE SET NULL;
CREATE FUNCTION public.flux_create_community(community_name text, community_kind text, community_description text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE cid uuid; comm uuid; BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;
 IF community_kind NOT IN ('community','channel') THEN RAISE EXCEPTION 'نوع غير صالح'; END IF;
 INSERT INTO public.conversations(title, kind, created_by) VALUES (trim(community_name), 'group', auth.uid()) RETURNING id INTO cid;
 INSERT INTO public.conversation_members(conversation_id, user_id) VALUES (cid, auth.uid());
 INSERT INTO public.communities(name, description, kind, owner_id, conversation_id) VALUES (trim(community_name), coalesce(community_description,''), community_kind, auth.uid(), cid) RETURNING id INTO comm;
 INSERT INTO public.community_members(community_id, user_id) VALUES (comm, auth.uid());
 RETURN comm; END $$;
REVOKE ALL ON FUNCTION public.flux_create_community(text,text,text) FROM PUBLIC; GRANT EXECUTE ON FUNCTION public.flux_create_community(text,text,text) TO authenticated;
CREATE FUNCTION public.flux_join_community(comm uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE c public.communities; BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;
 SELECT * INTO c FROM public.communities WHERE id=comm AND status='active';
 IF c.id IS NULL THEN RAISE EXCEPTION 'المجتمع غير متاح'; END IF;
 INSERT INTO public.community_members(community_id, user_id) VALUES (comm, auth.uid()) ON CONFLICT DO NOTHING;
 IF c.conversation_id IS NOT NULL THEN INSERT INTO public.conversation_members(conversation_id, user_id) VALUES (c.conversation_id, auth.uid()) ON CONFLICT DO NOTHING; END IF;
 RETURN c.conversation_id; END $$;
REVOKE ALL ON FUNCTION public.flux_join_community(uuid) FROM PUBLIC; GRANT EXECUTE ON FUNCTION public.flux_join_community(uuid) TO authenticated;
CREATE FUNCTION public.flux_channel_writer(cid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT NOT EXISTS(SELECT 1 FROM public.communities WHERE conversation_id=cid AND kind='channel' AND owner_id<>auth.uid()) $$;
DROP POLICY messages_insert ON public.messages;
CREATE POLICY messages_insert ON public.messages FOR INSERT TO authenticated WITH CHECK(public.flux_member(conversation_id) AND sender_id=auth.uid() AND public.flux_channel_writer(conversation_id));

ALTER TABLE public.statuses ADD COLUMN IF NOT EXISTS media_path text;
ALTER TABLE public.statuses ADD COLUMN IF NOT EXISTS media_kind text CHECK (media_kind IN ('image','video'));
CREATE POLICY status_media_read ON storage.objects FOR SELECT TO authenticated USING (bucket_id='statuses');
CREATE POLICY status_media_upload ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id='statuses' AND (storage.foldername(name))[1]=auth.uid()::text);
ALTER PUBLICATION supabase_realtime ADD TABLE public.conversation_members;