-- 여행 삭제가 FK 참조 잠금을 기다리는 사이에 커밋된 행은 구버전의 단일 CTE에 보이지 않는다.
-- VOLATILE 함수만 새 스냅숏에서 읽는다. 이미 옮겨진 행은 검사 대상에서 자연히 빠진다.
CREATE FUNCTION public.trip_dependents(target uuid)
RETURNS TABLE(kind text, id text)
LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
  SELECT 'item', id::text FROM public.schedule_items WHERE trip_id = target
  UNION ALL SELECT 'expense', id::text FROM public.budget_items WHERE trip_id = target
  UNION ALL SELECT 'personal', user_id FROM public.trip_personal_budgets WHERE trip_id = target
  UNION ALL SELECT 'member', user_id FROM public.trip_members WHERE trip_id = target
$$;
--> statement-breakpoint
CREATE FUNCTION public.current_trip_dependents(target uuid)
RETURNS TABLE(kind text, id text)
LANGUAGE sql VOLATILE SET search_path = pg_catalog AS $$
  SELECT * FROM public.trip_dependents(target)
$$;
--> statement-breakpoint
-- 연쇄 삭제도 여행 행 잠금을 기다렸을 수 있으므로 최신 멤버를 확인한다.
CREATE FUNCTION public.has_current_trip_member(target uuid) RETURNS boolean
LANGUAGE sql VOLATILE SET search_path = pg_catalog AS $$
  SELECT EXISTS (SELECT FROM public.trip_members WHERE trip_id = target)
$$;
--> statement-breakpoint
CREATE FUNCTION public.guard_trip_removal() RETURNS trigger
LANGUAGE plpgsql STABLE SET search_path = pg_catalog AS $$
BEGIN
  -- 회원 삭제의 FK 연쇄 삭제라면 승계 대상이 남아 있어서는 안 된다.
  IF NOT EXISTS (SELECT FROM public."user" WHERE id = OLD.user_id) THEN
    IF public.has_current_trip_member(OLD.id) THEN
      RAISE EXCEPTION 'trip membership changed during account deletion' USING ERRCODE = '40001';
    END IF;
  ELSIF EXISTS (
    SELECT * FROM public.current_trip_dependents(OLD.id)
    EXCEPT SELECT * FROM public.trip_dependents(OLD.id)
  ) THEN
    -- 기록 재참여와 원본 여행 삭제 양쪽에서 새로 저장된 행이 누락되면 중단한다.
    RAISE EXCEPTION 'trip changed during removal' USING ERRCODE = '40001';
  END IF;
  RETURN OLD;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER guard_trip_removal BEFORE DELETE ON public.trips
FOR EACH ROW EXECUTE FUNCTION public.guard_trip_removal();
--> statement-breakpoint
CREATE FUNCTION public.guard_private_item_removal() RETURNS trigger
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog AS $$
BEGIN
  -- 계정이 없어져도 남는 여행에서는 타인의 지출을 먼저 일정 밖으로 옮겨야 한다.
  IF NOT EXISTS (SELECT FROM public."user" WHERE id = OLD.for_user_id)
    AND EXISTS (SELECT FROM public.trips WHERE id = OLD.trip_id AND user_id <> OLD.for_user_id)
    AND EXISTS (SELECT FROM public.budget_items WHERE schedule_item_id = OLD.id AND owner_user_id IS DISTINCT FROM OLD.for_user_id)
  THEN
    RAISE EXCEPTION 'expense changed during account deletion' USING ERRCODE = '40001';
  END IF;
  RETURN OLD;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER guard_private_item_removal BEFORE DELETE ON public.schedule_items
FOR EACH ROW WHEN (OLD.for_user_id IS NOT NULL) EXECUTE FUNCTION public.guard_private_item_removal();
--> statement-breakpoint
-- 구버전은 초대 링크를 읽고 멤버를 넣는 사이에 회원이나 여행이 삭제될 수 있다.
-- FK가 문장 끝에 확인하기 전에 참조 대상을 확보한다. 삭제가 이미 잠근 경우
-- 기록 이동까지 진행하지 않고 참여를 거절한다. 주인 양도(editor)는 제외한다.
CREATE FUNCTION public.guard_invite_target() RETURNS trigger
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog AS $$
BEGIN
  PERFORM 1 FROM public."user" WHERE id = NEW.user_id FOR KEY SHARE NOWAIT;
  IF NOT FOUND THEN RETURN NULL; END IF;
  PERFORM 1 FROM public.trips WHERE id = NEW.trip_id FOR KEY SHARE NOWAIT;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN NEW;
EXCEPTION WHEN lock_not_available THEN
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER verify_invite_target BEFORE INSERT ON public.trip_members
FOR EACH ROW WHEN (NEW.role = 'viewer') EXECUTE FUNCTION public.guard_invite_target();
--> statement-breakpoint
-- 승계 대상의 멤버 행은 정상 승계 중에도 지운다. 멤버 행 유무 대신
-- 승계자를 고른 뒤 나가기가 커밋해 새로 생긴 분리 기록으로만 충돌을 판단한다.
CREATE FUNCTION public.current_detached_ids(source_id uuid, member_id text) RETURNS SETOF uuid
LANGUAGE sql VOLATILE SET search_path = pg_catalog AS $$
  SELECT id FROM public.trips WHERE detached_from_trip_id = source_id AND user_id = member_id
$$;
--> statement-breakpoint
CREATE FUNCTION public.guard_departed_heir() RETURNS trigger
LANGUAGE plpgsql STABLE SET search_path = pg_catalog AS $$
BEGIN
  IF EXISTS (
    SELECT * FROM public.current_detached_ids(OLD.id, NEW.user_id)
    EXCEPT SELECT id FROM public.trips WHERE detached_from_trip_id = OLD.id AND user_id = NEW.user_id
  ) THEN
    RAISE EXCEPTION 'successor left during ownership transfer' USING ERRCODE = '40001';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER guard_departed_heir BEFORE UPDATE OF user_id ON public.trips
FOR EACH ROW WHEN (OLD.user_id IS DISTINCT FROM NEW.user_id)
EXECUTE FUNCTION public.guard_departed_heir();

--> statement-breakpoint
CREATE FUNCTION public.current_item_expenses(target uuid) RETURNS SETOF uuid
LANGUAGE sql VOLATILE SET search_path = pg_catalog AS $$
  SELECT id FROM public.budget_items WHERE schedule_item_id = target
$$;
--> statement-breakpoint
CREATE FUNCTION public.guard_item_expenses() RETURNS trigger
LANGUAGE plpgsql STABLE SET search_path = pg_catalog AS $$
BEGIN
  IF EXISTS (
    SELECT * FROM public.current_item_expenses(OLD.id)
    EXCEPT SELECT id FROM public.budget_items WHERE schedule_item_id = OLD.id
  ) THEN
    RAISE EXCEPTION 'expense changed during schedule deletion' USING ERRCODE = '40001';
  END IF;
  RETURN OLD;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER guard_item_expenses BEFORE DELETE ON public.schedule_items
FOR EACH ROW EXECUTE FUNCTION public.guard_item_expenses();
--> statement-breakpoint
-- 옛 실제 금액 비우기는 예상액이 없던 행을 id로 삭제한다. 기다리는 사이
-- 예상액이 새로 생겼다면 DELETE가 재확인한 OLD와 문장 시작 시점의 행이 다르다.
CREATE FUNCTION public.guard_new_estimate() RETURNS trigger
LANGUAGE plpgsql STABLE SET search_path = pg_catalog AS $$
BEGIN
  IF EXISTS (SELECT FROM public.budget_items WHERE id = OLD.id AND estimate_amount IS NULL) THEN
    RAISE EXCEPTION 'estimate added during payment removal' USING ERRCODE = '40001';
  END IF;
  RETURN OLD;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER guard_new_estimate BEFORE DELETE ON public.budget_items
FOR EACH ROW WHEN (OLD.schedule_item_id IS NOT NULL AND OLD.estimate_amount IS NOT NULL)
EXECUTE FUNCTION public.guard_new_estimate();
