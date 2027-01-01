-- Migration: add_realtime_to_core_tables
-- season, song, comment, player의 변경을 Realtime으로 전달한다.
-- REPLICA IDENTITY FULL: UPDATE 이벤트에 이전 seasonId가 있어야 곡이 빠진 시즌도 갱신할 수 있다.
-- 이미 설정된 DB에 다시 적용해도 된다.

DO $$
DECLARE
  target text;
BEGIN
  FOREACH target IN ARRAY ARRAY['season', 'song', 'comment', 'player'] LOOP
    EXECUTE format('ALTER TABLE public.%I REPLICA IDENTITY FULL', target);

    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = target
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', target);
    END IF;
  END LOOP;
END $$;
