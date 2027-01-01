-- 구버전의 지출 저장은 여행 잠금을 잡지 않는다. FK의 KEY SHARE만으로는
-- 나가기·재참여가 일정의 trip_id를 바꾸는 것을 막지 못하므로 SHARE로 이동과 순서를 맞춘다.
-- 같은 문에서 일정과 지출을 함께 옮길 수 있도록 모든 CTE가 끝난 뒤 검사한다.
CREATE FUNCTION public.guard_expense_schedule_trip() RETURNS trigger
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog AS $$
BEGIN
  PERFORM 1 FROM public.schedule_items
    WHERE id = NEW.schedule_item_id AND trip_id = NEW.trip_id
    FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'schedule moved during expense write' USING ERRCODE = '40001';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER guard_expense_schedule_trip
AFTER INSERT OR UPDATE OF schedule_item_id, trip_id ON public.budget_items
FOR EACH ROW WHEN (NEW.schedule_item_id IS NOT NULL)
EXECUTE FUNCTION public.guard_expense_schedule_trip();
--> statement-breakpoint
-- 지출 저장이 먼저였다면 이동 문이 시작된 뒤에 커밋된 지출을 이동 CTE가 못 본다.
-- 남의 여행에 붙은 지출을 남기지 않도록 이동 전체를 취소하고 새 스냅숏으로 다시 시도한다.
CREATE FUNCTION public.guard_moved_schedule_expenses() RETURNS trigger
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog AS $$
BEGIN
  -- 내 돈과 모임 돈은 서로 다른 부분 색인을 쓴다.
  IF EXISTS (SELECT FROM public.budget_items
    WHERE schedule_item_id = NEW.id AND owner_user_id IS NOT NULL AND trip_id <> NEW.trip_id)
    OR EXISTS (SELECT FROM public.budget_items
    WHERE schedule_item_id = NEW.id AND owner_user_id IS NULL AND trip_id <> NEW.trip_id)
  THEN
    RAISE EXCEPTION 'expense added during schedule move' USING ERRCODE = '40001';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER guard_moved_schedule_expenses
AFTER UPDATE OF trip_id ON public.schedule_items
FOR EACH ROW WHEN (OLD.trip_id IS DISTINCT FROM NEW.trip_id)
EXECUTE FUNCTION public.guard_moved_schedule_expenses();
