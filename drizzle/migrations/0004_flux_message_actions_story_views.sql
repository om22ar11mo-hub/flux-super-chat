ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS reply_to uuid;
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
ALTER TABLE public.messages REPLICA IDENTITY FULL;

CREATE TABLE public.message_hidden(message_id uuid NOT NULL, user_id uuid NOT NULL DEFAULT auth.uid(), PRIMARY KEY(message_id,user_id));
GRANT SELECT,INSERT ON public.message_hidden TO authenticated; GRANT ALL ON public.message_hidden TO service_role;
ALTER TABLE public.message_hidden ENABLE ROW LEVEL SECURITY;
CREATE POLICY hidden_read ON public.message_hidden FOR SELECT TO authenticated USING(user_id=auth.uid());
CREATE POLICY hidden_add ON public.message_hidden FOR INSERT TO authenticated WITH CHECK(user_id=auth.uid() AND EXISTS(SELECT 1 FROM public.messages m WHERE m.id=message_id));

CREATE TABLE public.message_reactions(message_id uuid NOT NULL, user_id uuid NOT NULL DEFAULT auth.uid(), emoji text NOT NULL CHECK(length(emoji) BETWEEN 1 AND 16), created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(message_id,user_id));
GRANT SELECT,INSERT,UPDATE,DELETE ON public.message_reactions TO authenticated; GRANT ALL ON public.message_reactions TO service_role;
ALTER TABLE public.message_reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.message_reactions REPLICA IDENTITY FULL;
CREATE POLICY reactions_read ON public.message_reactions FOR SELECT TO authenticated USING(EXISTS(SELECT 1 FROM public.messages m WHERE m.id=message_id));
CREATE POLICY reactions_add ON public.message_reactions FOR INSERT TO authenticated WITH CHECK(user_id=auth.uid() AND EXISTS(SELECT 1 FROM public.messages m WHERE m.id=message_id AND m.deleted_at IS NULL));
CREATE POLICY reactions_change ON public.message_reactions FOR UPDATE TO authenticated USING(user_id=auth.uid()) WITH CHECK(user_id=auth.uid());
CREATE POLICY reactions_remove ON public.message_reactions FOR DELETE TO authenticated USING(user_id=auth.uid());

CREATE OR REPLACE FUNCTION public.flux_delete_message(mid uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  UPDATE public.messages SET deleted_at=now(), body='تم حذف هذه الرسالة', attachment_path=NULL, kind='text'
  WHERE id=mid AND sender_id=auth.uid() AND deleted_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'لا يمكنك حذف هذه الرسالة'; END IF;
  DELETE FROM public.message_reactions WHERE message_id=mid;
END $$;
REVOKE ALL ON FUNCTION public.flux_delete_message(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.flux_delete_message(uuid) TO authenticated;

GRANT UPDATE(body) ON public.statuses TO authenticated;
CREATE POLICY statuses_edit ON public.statuses FOR UPDATE TO authenticated USING(user_id=auth.uid()) WITH CHECK(user_id=auth.uid());

CREATE TABLE public.status_views(status_id uuid NOT NULL REFERENCES public.statuses(id) ON DELETE CASCADE, viewer_id uuid NOT NULL DEFAULT auth.uid(), viewed_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(status_id,viewer_id));
GRANT SELECT,INSERT ON public.status_views TO authenticated; GRANT ALL ON public.status_views TO service_role;
ALTER TABLE public.status_views ENABLE ROW LEVEL SECURITY;
CREATE POLICY views_read ON public.status_views FOR SELECT TO authenticated USING(viewer_id=auth.uid() OR EXISTS(SELECT 1 FROM public.statuses s WHERE s.id=status_id AND s.user_id=auth.uid()));
CREATE POLICY views_add ON public.status_views FOR INSERT TO authenticated WITH CHECK(viewer_id=auth.uid() AND EXISTS(SELECT 1 FROM public.statuses s WHERE s.id=status_id AND s.user_id<>auth.uid() AND s.expires_at>now()));

ALTER PUBLICATION supabase_realtime ADD TABLE public.message_reactions;
ALTER PUBLICATION supabase_realtime ADD TABLE public.status_views;
ALTER PUBLICATION supabase_realtime ADD TABLE public.statuses;