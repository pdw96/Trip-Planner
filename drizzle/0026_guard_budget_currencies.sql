-- 구버전은 trips 행을 잠그지 않는다. 두 버전 모두 쓰는 예산 행에서 지출과 통화 변경을 직렬화한다.
-- READ COMMITTED에서 VOLATILE 함수 안의 별도 조회는 잠금 대기 중 커밋된 변경도 확인한다.
CREATE FUNCTION public.guard_budget_item_currency() RETURNS trigger
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog AS $$
BEGIN
  -- 기록 분리 시 같은 문장의 다른 CTE가 예산 사본을 만들므로 AFTER에서 확인한다.
  -- 공유 잠금은 다른 지출을 허용하고 통화 변경만 커밋까지 기다리게 한다.
  PERFORM 1 FROM public.trip_budgets AS tb
    WHERE tb.trip_id = NEW.trip_id
      AND (NEW.estimate_currency IS NULL OR NEW.estimate_currency IN (tb.currency, tb.local_currency))
      AND (NEW.actual_currency IS NULL OR NEW.actual_currency IN (tb.currency, tb.local_currency))
    FOR SHARE;
  IF NOT FOUND THEN
    -- 이동이나 복사 중 한 행만 빠지면 기록이 손상되므로 문장 전체를 취소한다.
    RAISE EXCEPTION 'budget item currency conflict'
      USING ERRCODE = '23514', CONSTRAINT = 'budget_items_trip_currency';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER guard_budget_item_currency
AFTER INSERT OR UPDATE OF trip_id, estimate_currency, actual_currency ON public.budget_items
FOR EACH ROW EXECUTE FUNCTION public.guard_budget_item_currency();
--> statement-breakpoint
CREATE FUNCTION public.guard_trip_budget_currency() RETURNS trigger
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog AS $$
BEGIN
  -- UPDATE가 예산 행 잠금을 얻은 뒤 남의 개인 지출까지 포함해 다시 확인한다.
  IF EXISTS (
    SELECT 1 FROM public.budget_items AS b
    WHERE b.trip_id = NEW.trip_id AND (
      NEW.currency <> OLD.currency
      OR (b.estimate_currency IS NOT NULL AND b.estimate_currency <> NEW.currency
          AND b.estimate_currency IS DISTINCT FROM NEW.local_currency)
      OR (b.actual_currency IS NOT NULL AND b.actual_currency <> NEW.currency
          AND b.actual_currency IS DISTINCT FROM NEW.local_currency)
    )
  ) THEN
    -- 양 버전 모두 UPSERT의 RETURNING이 비면 통화 변경 불가로 처리한다.
    RETURN NULL;
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER guard_trip_budget_currency
BEFORE UPDATE OF currency, local_currency ON public.trip_budgets
FOR EACH ROW WHEN (OLD.currency IS DISTINCT FROM NEW.currency
                   OR OLD.local_currency IS DISTINCT FROM NEW.local_currency)
EXECUTE FUNCTION public.guard_trip_budget_currency();
